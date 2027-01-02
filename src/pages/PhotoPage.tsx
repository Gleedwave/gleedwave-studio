import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type DragEvent,
} from 'react';
import {
  ArrowLeft,
  Download,
  Moon,
  Redo2,
  Sun,
  Undo2,
  Upload,
  X,
} from 'lucide-react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { GleedwaveEmblem } from '../components/GleedwaveBrand';
import { LazyStockPhotoPicker } from '../components/LazyStockPhotoPicker';
import { fetchStockPhotoAsFile, type StockPhoto } from '../lib/stockPhotos';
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
  SKY_PRESETS,
  sampleSkyLighting,
  segmentBackgroundOnnx,
  segmentSkyOnnx,
  type SkyPreset,
} from '../utils/photoAiSegmentation';
import type {
  CanvasExpandPadding,
  CanvasExpandPreset,
} from '../features/photo/canvasExpand';
import type { AutopilotReport } from '../features/photo/photoAutopilot';
import {
  createSmallThumbnailUrl,
  readImageDimensions,
  revokeManagedBlobUrl,
  titleFromFilename,
} from '../features/photo/batchPhotoMemory';
import {
  decodeFileIfRaw,
  extractImageFilesFromDataTransfer,
  getFileDuplicateKey,
  hasFileDragPayload,
  isRawPhotoFile,
  isSupportedImportImageFile,
  runBatchedThumbnailQueue,
  type GeneratedThumbInfo,
} from '../features/photo/photoImportDrop';
import {
  PhotoImportModal,
  type PhotoImportBatchMode,
} from '../components/photo/PhotoImportModal';
import {
  DEFAULT_ADJUSTMENTS,
  DEFAULT_AI_DENOISE,
  DEFAULT_AUTO_RESTORE,
  DEFAULT_BACKGROUND_GRADIENT,
  DEFAULT_COLORIZE,
  DEFAULT_COPY_SETTINGS_MASK,
  DEFAULT_DEPTH_RELIGHT,
  DEFAULT_DOCUMENT_BORDER,
  DEFAULT_FACE_RESTORE,
  DEFAULT_LENS_BLUR,
  DEFAULT_LOCAL_MASK_ADJUSTMENTS,
  DEFAULT_POINT_COLOR,
  DEFAULT_RETOUCH_SETTINGS,
  DEFAULT_SCRATCH_REPAIR,
  DEFAULT_SKIN_SMOOTH,
  createDefaultLocalMask,
  createLayerId,
  hasActiveLocalMasks,
  isNeutralAdjustments,
  type ActiveLutState,
  type AdjustmentLayer,
  type AiDenoiseState,
  type AutoRestoreState,
  type ColorAdjustments,
  type ColorizeState,
  type CopiedPhotoEdits,
  type CopySettingsMask,
  type CropAspectPreset,
  type CropRect,
  type DepthRelightState,
  type DocumentBorderConfig,
  type ExportMime,
  type FaceRestoreState,
  type FilmstripFilter,
  type FilmstripPhotoItem,
  type FrameMaskKind,
  type ImageLayer,
  type LayerMaskData,
  type LensBlurState,
  type LibraryCollection,
  type LibraryViewMode,
  type LocalMaskAdjustments,
  type LocalMaskKind,
  type ObjectRemovalMode,
  type PhotoAlbum,
  type PhotoDocumentSnapshot,
  type PhotoFlag,
  type PhotoLayer,
  type PhotoLeftTab,
  type PhotoLocalMask,
  type PhotoMeta,
  type PhotoProjectState,
  type PhotoTemplatePreset,
  type RetouchBrushSettings,
  type RetouchTool,
  type ScratchRepairState,
  type ShapeKind,
  type ShapeLayer,
  type SkinSmoothConfig,
  type SkyLayerConfig,
  type SmartSelectPoint,
  type TextLayer,
} from '../components/photo/types';
import { PHOTO_TEMPLATES, createDefaultPhotoLayers } from '../components/photo/templates';
import {
  downloadDataUrl,
  downloadTextFile,
  normalizeStoredPhotoProject,
  parsePhotoDocumentJSON,
  readImageFileToLayer,
  serializePhotoDocument,
} from '../components/photo/serializer';
import {
  KonvaStage,
  type KonvaStageHandle,
  type KonvaViewportMetrics,
} from '../components/photo/KonvaStage';
import { LeftRail } from '../components/photo/LeftRail';
import { PropertiesPanel } from '../components/photo/PropertiesPanel';
import { PhotoExportModal } from '../components/photo/PhotoExportModal';
import { PhotoFilmstrip } from '../components/photo/PhotoFilmstrip';
import { LibraryGalleryStage } from '../components/photo/LibraryGalleryStage';
import {
  MobilePhotoWorkspace,
  type MobilePhotoCategory,
} from '../components/photo/MobilePhotoWorkspace';
import { DesktopPhotoWorkspace } from '../components/photo/DesktopPhotoWorkspace';
import {
  computeAutoFixAdjustments,
  computeWhiteBalanceFromSampleRgb,
} from '../components/photo/colorEngine';
import { loadHtmlImage } from '../components/photo/renderPipeline';
import {
  applyMaskObjectRemoval,
  buildSmartSelectOverlayCanvas,
  computeMagicWandSelection,
  deleteMagicWandSelection,
  ensureDocumentFontsLoaded,
  selectionToMaskDataUrl,
  type MagicWandSelection,
} from '../components/photo/retouchEngine';
import {
  PHOTO_STARTER_LIBRARY,
  type PhotoLibraryItem,
} from '../photo/photoLibrary';
import type { TextPreset } from '../lib/textPresets';
import '../components/photo/photoEditor.css';
import '../components/photo/photoMobile.css';
import '../components/photo/photoDesktop.css';

const MOBILE_PHOTO_MEDIA_QUERY = '(max-width: 767.98px), (max-width: 960px) and (max-height: 500px)';
const DESKTOP_PRO_MEDIA_QUERY = '(min-width: 1024px)';

const MAX_HISTORY = 50;
const FILMSTRIP_COLLAPSED_KEY = 'gleedwave.photo.filmstrip.collapsed.v1';
const PHOTO_FAVORITES_KEY = 'gleedwave.photo.favorites.v1';
const PHOTO_META_KEY = 'gleedwave.photo.meta.v1';
const PHOTO_ALBUMS_KEY = 'gleedwave.photo.albums.v1';

function readStoredPhotoMeta(): Record<string, PhotoMeta> {
  try {
    const raw = window.localStorage.getItem(PHOTO_META_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    if (parsed && typeof parsed === 'object') return parsed as Record<string, PhotoMeta>;
  } catch {
    // ignore storage errors
  }
  return {};
}

function buildDefaultAlbums(): PhotoAlbum[] {
  const byCategory = (cat: string) =>
    PHOTO_STARTER_LIBRARY.filter((s) => s.category === cat)
      .slice(0, 8)
      .map((s) => s.id);
  return [
    { id: 'album-landscapes', name: 'Landscapes', photoIds: byCategory('Landscape') },
    { id: 'album-portraits', name: 'Portraits', photoIds: byCategory('Portrait') },
    { id: 'album-street', name: 'Street & City', photoIds: byCategory('Street & City') },
  ];
}

function readStoredAlbums(): PhotoAlbum[] {
  try {
    const raw = window.localStorage.getItem(PHOTO_ALBUMS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed as PhotoAlbum[];
    }
  } catch {
    // ignore storage errors
  }
  return buildDefaultAlbums();
}

const FALLBACK_CANVAS_THUMB =
  'data:image/svg+xml;utf8,' +
  encodeURIComponent(
    '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="120" viewBox="0 0 160 120"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="#1e293b"/><stop offset="100%" stop-color="#0f172a"/></linearGradient></defs><rect width="160" height="120" fill="url(#g)"/><rect x="34" y="28" width="92" height="64" rx="8" fill="none" stroke="#475569" stroke-width="2"/><circle cx="62" cy="50" r="7" fill="#3b82f6"/><path d="M44 82l24-22 18 16 14-12 16 18z" fill="#334155"/></svg>',
  );

function isSnapshotEdited(snap: PhotoDocumentSnapshot): boolean {
  if (!isNeutralAdjustments(snap.adjustments)) return true;
  if (snap.activePresetId) return true;
  if (snap.layers.length > 1) return true;
  for (const l of snap.layers) {
    if (l.kind === 'image') {
      if (!isNeutralAdjustments(l.adjustments)) return true;
      if (l.activeLut) return true;
      if (hasActiveLocalMasks(l.localMasks)) return true;
      if (l.rotation !== 0 || l.flipX || l.flipY) return true;
      if (l.frameMask && l.frameMask !== 'none') return true;
    } else {
      return true;
    }
  }
  return false;
}

function getSnapshotThumbUrl(snap: PhotoDocumentSnapshot): string {
  for (let i = snap.layers.length - 1; i >= 0; i--) {
    const l = snap.layers[i];
    if (l.kind === 'image' && l.src) return l.src;
  }
  return FALLBACK_CANVAS_THUMB;
}

function buildStockPhotoSnapshot(item: PhotoLibraryItem): PhotoDocumentSnapshot {
  const baseLayer: ImageLayer = {
    id: createLayerId('img'),
    name: item.title,
    kind: 'image',
    visible: true,
    locked: false,
    opacity: 100,
    blendMode: 'normal',
    x: 0,
    y: 0,
    width: item.width,
    height: item.height,
    rotation: 0,
    flipX: false,
    flipY: false,
    src: item.fullUrl,
    naturalWidth: item.width,
    naturalHeight: item.height,
    adjustments: { ...DEFAULT_ADJUSTMENTS },
    activeLut: null,
  };
  return {
    docWidth: item.width,
    docHeight: item.height,
    backgroundColor: '#0f172a',
    transparentBackground: false,
    border: { ...DEFAULT_DOCUMENT_BORDER },
    layers: [baseLayer],
    selectedLayerId: baseLayer.id,
    adjustments: { ...DEFAULT_ADJUSTMENTS },
    activePresetId: null,
  };
}

function readStoredFavorites(): Set<string> {
  try {
    const raw = window.localStorage.getItem(PHOTO_FAVORITES_KEY);
    if (!raw) return new Set();
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed)) {
      return new Set(parsed.filter((v): v is string => typeof v === 'string'));
    }
  } catch {
    // ignore storage errors
  }
  return new Set();
}

function readStoredFilmstripCollapsed(): boolean {
  try {
    return window.localStorage.getItem(FILMSTRIP_COLLAPSED_KEY) === 'true';
  } catch {
    return false;
  }
}

let cachedInitialProject: PhotoProjectState | null = null;

function getInitialPhotoProjectState(): PhotoProjectState {
  if (cachedInitialProject) return cachedInitialProject;
  const starter = createDefaultPhotoLayers();
  cachedInitialProject = {
    version: 3,
    ...starter,
    border: { ...DEFAULT_DOCUMENT_BORDER },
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
    backgroundGradient: state.backgroundGradient,
    border: state.border,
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

function getAspectRatioValue(preset: CropAspectPreset): number | null {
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

export default function PhotoPage() {
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const { activeKit } = useBrainStore();
  const {
    presets: colorPresets,
    savePreset: saveCustomPreset,
    renamePreset: renameCustomPreset,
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
  const filmstripInputRef = useRef<HTMLInputElement | null>(null);
  const replaceImageInputRef = useRef<HTMLInputElement | null>(null);
  const jsonInputRef = useRef<HTMLInputElement | null>(null);
  const interactionSnapshotRef = useRef<PhotoDocumentSnapshot | null>(null);
  const consumedHandoffIdRef = useRef<string | null>(null);
  const locationHandoffRef = useRef(false);

  const navigate = useNavigate();
  const [isMobileLayout, setIsMobileLayout] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia(MOBILE_PHOTO_MEDIA_QUERY).matches : false,
  );
  const [isDesktopProLayout, setIsDesktopProLayout] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.matchMedia(DESKTOP_PRO_MEDIA_QUERY).matches : true,
  );
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [viewportMetrics, setViewportMetrics] = useState<KonvaViewportMetrics | null>(null);
  const [mobileActiveCategory, setMobileActiveCategory] = useState<MobilePhotoCategory | null>(
    null,
  );
  const [pressHoldBefore, setPressHoldBefore] = useState(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mql = window.matchMedia(MOBILE_PHOTO_MEDIA_QUERY);
    const onChange = (e: MediaQueryListEvent) => setIsMobileLayout(e.matches);
    setIsMobileLayout(mql.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mql = window.matchMedia(DESKTOP_PRO_MEDIA_QUERY);
    const onChange = (e: MediaQueryListEvent) => setIsDesktopProLayout(e.matches);
    setIsDesktopProLayout(mql.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onFsChange = () => {
      if (!document.fullscreenElement) {
        setIsFullScreen((cur) => (cur ? false : cur));
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const handleToggleFullScreen = useCallback(() => {
    setIsFullScreen((prev) => {
      const next = !prev;
      if (typeof document !== 'undefined') {
        if (next && document.documentElement.requestFullscreen && !document.fullscreenElement) {
          void document.documentElement.requestFullscreen().catch(() => {
            // CSS fullscreen fallback remains active
          });
        } else if (!next && document.fullscreenElement && document.exitFullscreen) {
          void document.exitFullscreen().catch(() => {
            // ignore
          });
        }
      }
      return next;
    });
  }, []);

  const handleExitFullScreen = useCallback(() => {
    setIsFullScreen(false);
    if (typeof document !== 'undefined' && document.fullscreenElement && document.exitFullscreen) {
      void document.exitFullscreen().catch(() => {
        // ignore
      });
    }
  }, []);

  const handleNavigateHome = useCallback(() => {
    if (saveStatus === 'saving') {
      const confirmed = window.confirm(
        'Your photo changes are still saving. Return to Studio Home anyway?',
      );
      if (!confirmed) return;
    }
    if (typeof document !== 'undefined' && document.fullscreenElement && document.exitFullscreen) {
      void document.exitFullscreen().catch(() => {
        // ignore
      });
    }
    navigate('/');
  }, [saveStatus, navigate]);

  const [topNavMode, setTopNavMode] = useState<'new' | 'library' | 'edit' | 'export'>('edit');
  const [leftTab, setLeftTab] = useState<PhotoLeftTab>('adjust');
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(true);
  const [showBefore, setShowBefore] = useState(false);
  const [past, setPast] = useState<PhotoDocumentSnapshot[]>([]);
  const [future, setFuture] = useState<PhotoDocumentSnapshot[]>([]);
  const [toast, setToast] = useState<string | null>(null);
  const [stockPickerOpen, setStockPickerOpen] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [newProjectModalOpen, setNewProjectModalOpen] = useState(false);

  // Lightroom-style Bottom Photos Filmstrip, Library, Ratings & Albums State
  const [filmstripCollapsed, setFilmstripCollapsed] = useState<boolean>(
    readStoredFilmstripCollapsed,
  );
  const [filmstripFilter, setFilmstripFilter] = useState<FilmstripFilter>('all');
  const [favoriteIds, setFavoriteIds] = useState<Set<string>>(readStoredFavorites);
  const [photoMetaMap, setPhotoMetaMap] = useState<Record<string, PhotoMeta>>(readStoredPhotoMeta);
  const [albums, setAlbums] = useState<PhotoAlbum[]>(readStoredAlbums);
  const [activeCollection, setActiveCollection] = useState<LibraryCollection>('all');
  const [libraryViewMode, setLibraryViewMode] = useState<LibraryViewMode>('filmstrip');
  const [copiedEdits, setCopiedEdits] = useState<CopiedPhotoEdits | null>(null);
  const [activePhotoId, setActivePhotoId] = useState<string>('project-main');

  // Local Masking state
  const [selectedMaskId, setSelectedMaskId] = useState<string | null>(null);
  const [showMaskOverlay, setShowMaskOverlay] = useState<boolean>(false);
  const [maskSliderDragging, setMaskSliderDragging] = useState<boolean>(false);
  const [maskBrushRadius, setMaskBrushRadius] = useState<number>(0.08);

  // Lightroom behavior: hide Rubylith overlay when switching to a different photo
  useEffect(() => {
    setShowMaskOverlay(false);
    setMaskSliderDragging(false);
  }, [activePhotoId]);

  // Safety listener: always restore overlay when pointer is released anywhere after slider drag
  useEffect(() => {
    if (!maskSliderDragging) return;
    const handlePointerEnd = () => setMaskSliderDragging(false);
    window.addEventListener('pointerup', handlePointerEnd);
    window.addEventListener('pointercancel', handlePointerEnd);
    return () => {
      window.removeEventListener('pointerup', handlePointerEnd);
      window.removeEventListener('pointercancel', handlePointerEnd);
    };
  }, [maskSliderDragging]);
  // Live hover preview for Presets tab
  const [hoveredPreset, setHoveredPreset] = useState<SharedColorPreset | null>(null);
  const [projectPhotos, setProjectPhotos] = useState<FilmstripPhotoItem[]>(() => {
    const snap = extractSnapshot(state);
    return [
      {
        id: 'project-main',
        title: projectName || 'Studio Photo',
        source: 'project',
        thumbUrl: getSnapshotThumbUrl(snap),
        fullUrl: getSnapshotThumbUrl(snap),
        width: snap.docWidth,
        height: snap.docHeight,
        snapshot: snap,
        edited: isSnapshotEdited(snap),
      },
    ];
  });

  // Interactive Transform / Crop / Straighten state
  const [cropRect, setCropRect] = useState<CropRect | null>(null);
  const [cropAspect, setCropAspect] = useState<CropAspectPreset>('free');
  const [straightenDeg, setStraightenDeg] = useState(0);

  // Client-side AI Canvas Expand (outpainting via lazy LaMa ONNX)
  const [expandActive, setExpandActive] = useState(false);
  const [expandPreset, setExpandPreset] = useState<CanvasExpandPreset>('16:9');
  const [expandPadding, setExpandPadding] = useState<CanvasExpandPadding | null>(null);
  const [expandStatus, setExpandStatus] = useState<string | null>(null);
  const [expandBusy, setExpandBusy] = useState(false);
  const expandAbortRef = useRef<AbortController | null>(null);
  const [canvasExpandSession] = useState(() => ({
    mod: null as typeof import('../features/photo/canvasExpand') | null,
    loadPromise: null as Promise<typeof import('../features/photo/canvasExpand')> | null,
  }));

  const loadCanvasExpand = useCallback(async () => {
    if (canvasExpandSession.mod) return canvasExpandSession.mod;
    if (!canvasExpandSession.loadPromise) {
      canvasExpandSession.loadPromise = import('../features/photo/canvasExpand').then((mod) => {
        canvasExpandSession.mod = mod;
        return mod;
      });
    }
    return canvasExpandSession.loadPromise;
  }, [canvasExpandSession]);

  // Client-side Photo Autopilot (plain Canvas2D, zero AI models)
  const [autopilotReport, setAutopilotReport] = useState<AutopilotReport | null>(null);
  const [autopilotBusy, setAutopilotBusy] = useState(false);
  const [autopilotLightApplied, setAutopilotLightApplied] = useState(false);
  const [autopilotSession] = useState(() => ({
    mod: null as typeof import('../features/photo/photoAutopilot') | null,
    loadPromise: null as Promise<typeof import('../features/photo/photoAutopilot')> | null,
  }));

  const loadPhotoAutopilot = useCallback(async () => {
    if (autopilotSession.mod) return autopilotSession.mod;
    if (!autopilotSession.loadPromise) {
      autopilotSession.loadPromise = import('../features/photo/photoAutopilot').then((mod) => {
        autopilotSession.mod = mod;
        return mod;
      });
    }
    return autopilotSession.loadPromise;
  }, [autopilotSession]);

  // Interactive Retouch state
  const [activeTool, setActiveTool] = useState<RetouchTool>('select');
  const [brushSettings, setBrushSettings] = useState<RetouchBrushSettings>(
    DEFAULT_RETOUCH_SETTINGS,
  );
  const [cloneSourcePickMode, setCloneSourcePickMode] = useState(false);
  const [magicSelection, setMagicSelection] = useState<MagicWandSelection | null>(null);
  const [bgRemovalStatus, setBgRemovalStatus] = useState<string | null>(null);
  const [skyReplaceStatus, setSkyReplaceStatus] = useState<string | null>(null);
  const [activeAiBackend, setActiveAiBackend] = useState<string | null>(null);
  const [objectRemovalMode, setObjectRemovalMode] = useState<ObjectRemovalMode>('brush');
  const [objectRemovalOp, setObjectRemovalOp] = useState<'add' | 'subtract'>('add');
  const [objectRemovalStatus, setObjectRemovalStatus] = useState<string | null>(null);
  const [smartSelectMaskCanvas, setSmartSelectMaskCanvas] = useState<HTMLCanvasElement | null>(null);
  const [smartSelectOverlayCanvas, setSmartSelectOverlayCanvas] = useState<HTMLCanvasElement | null>(null);
  const [smartSelectPoints, setSmartSelectPoints] = useState<SmartSelectPoint[]>([]);
  const [smartSelectLayerId, setSmartSelectLayerId] = useState<string | null>(null);
  const [smartSelectBusy, setSmartSelectBusy] = useState(false);

  const [samSessionState] = useState(() => ({
    loaded: false,
    mod: null as typeof import('../photo/samWebClient') | null,
    loadPromise: null as Promise<typeof import('../photo/samWebClient')> | null,
  }));
  const [lamaSessionState] = useState(() => ({
    loaded: false,
    mod: null as typeof import('../features/photo/lamaWebClient') | null,
    loadPromise: null as Promise<typeof import('../features/photo/lamaWebClient')> | null,
  }));
  const samAbortRef = useRef<AbortController | null>(null);
  const lamaAbortRef = useRef<AbortController | null>(null);
  const smartSelectSourceCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const loadSamClient = useCallback(async () => {
    if (samSessionState.mod) return samSessionState.mod;
    if (!samSessionState.loadPromise) {
      samSessionState.loaded = true;
      samSessionState.loadPromise = import('../photo/samWebClient').then((mod) => {
        samSessionState.mod = mod;
        return mod;
      });
    }
    return samSessionState.loadPromise;
  }, [samSessionState]);

  const loadLamaClient = useCallback(async () => {
    if (lamaSessionState.mod) return lamaSessionState.mod;
    if (!lamaSessionState.loadPromise) {
      lamaSessionState.loaded = true;
      lamaSessionState.loadPromise = import('../features/photo/lamaWebClient').then((mod) => {
        lamaSessionState.mod = mod;
        return mod;
      });
    }
    return lamaSessionState.loadPromise;
  }, [lamaSessionState]);

  // AI Lens Blur & 3D Depth Relight (shared Depth Anything V2 Small) state & lazy loader
  const [lensBlur, setLensBlur] = useState<LensBlurState>(DEFAULT_LENS_BLUR);
  const [lensBlurStatus, setLensBlurStatus] = useState<string | null>(null);
  const [lensBlurBusy, setLensBlurBusy] = useState(false);
  const [lensBlurPreview, setLensBlurPreview] = useState<{
    layerId: string;
    canvas: HTMLCanvasElement;
    tick: number;
  } | null>(null);
  const [depthRelight, setDepthRelight] = useState<DepthRelightState>(DEFAULT_DEPTH_RELIGHT);
  const [depthRelightStatus, setDepthRelightStatus] = useState<string | null>(null);
  const [depthRelightBusy, setDepthRelightBusy] = useState(false);
  const [depthRelightPreview, setDepthRelightPreview] = useState<{
    layerId: string;
    canvas: HTMLCanvasElement;
    tick: number;
  } | null>(null);
  const depthRelightPreviewCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [depthSessionState] = useState(() => ({
    loaded: false,
    mod: null as typeof import('../features/photo/depthWebClient') | null,
    loadPromise: null as Promise<typeof import('../features/photo/depthWebClient')> | null,
    renderer: null as typeof import('../features/photo/lensBlurRenderer') | null,
    rendererPromise: null as Promise<typeof import('../features/photo/lensBlurRenderer')> | null,
    relightRenderer: null as typeof import('../features/photo/depthRelight') | null,
    relightRendererPromise: null as Promise<typeof import('../features/photo/depthRelight')> | null,
  }));
  const depthAbortRef = useRef<AbortController | null>(null);
  const lensBlurSourceCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const lensBlurLayerIdRef = useRef<string | null>(null);
  const lensBlurDepthRef = useRef<{
    depth: Float32Array;
    width: number;
    height: number;
    imageKey: string;
  } | null>(null);

  const loadDepthClient = useCallback(async () => {
    if (depthSessionState.mod) return depthSessionState.mod;
    if (!depthSessionState.loadPromise) {
      depthSessionState.loaded = true;
      depthSessionState.loadPromise = import('../features/photo/depthWebClient').then((mod) => {
        depthSessionState.mod = mod;
        return mod;
      });
    }
    return depthSessionState.loadPromise;
  }, [depthSessionState]);

  const loadLensBlurRenderer = useCallback(async () => {
    if (depthSessionState.renderer) return depthSessionState.renderer;
    if (!depthSessionState.rendererPromise) {
      depthSessionState.rendererPromise = import('../features/photo/lensBlurRenderer').then(
        (mod) => {
          depthSessionState.renderer = mod;
          return mod;
        },
      );
    }
    return depthSessionState.rendererPromise;
  }, [depthSessionState]);

  const loadDepthRelightRenderer = useCallback(async () => {
    if (depthSessionState.relightRenderer) return depthSessionState.relightRenderer;
    if (!depthSessionState.relightRendererPromise) {
      depthSessionState.relightRendererPromise = import('../features/photo/depthRelight').then(
        (mod) => {
          depthSessionState.relightRenderer = mod;
          return mod;
        },
      );
    }
    return depthSessionState.relightRendererPromise;
  }, [depthSessionState]);

  // AI Face Recovery (MediaPipe FaceLandmarker + ONNX/fallback) state & lazy loader
  const [faceRestore, setFaceRestore] = useState<FaceRestoreState>(DEFAULT_FACE_RESTORE);
  const [faceRestoreStatus, setFaceRestoreStatus] = useState<string | null>(null);
  const [faceRestoreBusy, setFaceRestoreBusy] = useState(false);
  const [faceRestorePreview, setFaceRestorePreview] = useState<{
    layerId: string;
    canvas: HTMLCanvasElement;
    tick: number;
  } | null>(null);
  const [faceRestoreSession] = useState(() => ({
    mod: null as typeof import('../features/photo/faceRestoreClient') | null,
    loadPromise: null as Promise<typeof import('../features/photo/faceRestoreClient')> | null,
  }));
  const faceRestoreAbortRef = useRef<AbortController | null>(null);
  const faceRestoreSourceCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const faceRestoreLayerIdRef = useRef<string | null>(null);
  const faceRestoreImageKeyRef = useRef<string | null>(null);
  const faceRestoreTimerRef = useRef<number | null>(null);

  const loadFaceRestoreClient = useCallback(async () => {
    if (faceRestoreSession.mod) return faceRestoreSession.mod;
    if (!faceRestoreSession.loadPromise) {
      faceRestoreSession.loadPromise = import('../features/photo/faceRestoreClient').then((mod) => {
        faceRestoreSession.mod = mod;
        return mod;
      });
    }
    return faceRestoreSession.loadPromise;
  }, [faceRestoreSession]);

  // AI Denoise (tiled ONNX + YCbCr bilateral fallback) state & lazy loader
  const [aiDenoise, setAiDenoise] = useState<AiDenoiseState>(DEFAULT_AI_DENOISE);
  const [aiDenoiseStatus, setAiDenoiseStatus] = useState<string | null>(null);
  const [aiDenoiseBusy, setAiDenoiseBusy] = useState(false);
  const [aiDenoisePreview, setAiDenoisePreview] = useState<{
    layerId: string;
    canvas: HTMLCanvasElement;
    tick: number;
  } | null>(null);
  const [denoiseSession] = useState(() => ({
    mod: null as typeof import('../features/photo/denoiseClient') | null,
    loadPromise: null as Promise<typeof import('../features/photo/denoiseClient')> | null,
  }));
  const denoiseAbortRef = useRef<AbortController | null>(null);
  const denoiseSourceCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const denoiseLayerIdRef = useRef<string | null>(null);
  const denoiseTimerRef = useRef<number | null>(null);

  const loadDenoiseClient = useCallback(async () => {
    if (denoiseSession.mod) return denoiseSession.mod;
    if (!denoiseSession.loadPromise) {
      denoiseSession.loadPromise = import('../features/photo/denoiseClient').then((mod) => {
        denoiseSession.mod = mod;
        return mod;
      });
    }
    return denoiseSession.loadPromise;
  }, [denoiseSession]);

  // AI Upscale (SPAN ONNX 2x / 4x) state & lazy loader
  const [upscaleScale, setUpscaleScale] = useState<2 | 4>(2);
  const [upscaleStatus, setUpscaleStatus] = useState<string | null>(null);
  const [upscaleBusy, setUpscaleBusy] = useState(false);
  const [upscaleSessionState] = useState(() => ({
    loaded: false,
    mod: null as typeof import('../features/photo/upscaleWebClient') | null,
    loadPromise: null as Promise<typeof import('../features/photo/upscaleWebClient')> | null,
  }));
  const upscaleAbortRef = useRef<AbortController | null>(null);

  const loadUpscaleClient = useCallback(async () => {
    if (upscaleSessionState.mod) return upscaleSessionState.mod;
    if (!upscaleSessionState.loadPromise) {
      upscaleSessionState.loaded = true;
      upscaleSessionState.loadPromise = import('../features/photo/upscaleWebClient').then(
        (mod) => {
          upscaleSessionState.mod = mod;
          return mod;
        },
      );
    }
    return upscaleSessionState.loadPromise;
  }, [upscaleSessionState]);

  // DDColor-tiny B&W -> Color state & lazy loader (zero top-level ONNX imports)
  const [colorize, setColorize] = useState<ColorizeState>(DEFAULT_COLORIZE);
  const [colorizeStatus, setColorizeStatus] = useState<string | null>(null);
  const [colorizeBusy, setColorizeBusy] = useState(false);
  const [colorizePreview, setColorizePreview] = useState<{
    layerId: string;
    canvas: HTMLCanvasElement;
    tick: number;
  } | null>(null);
  const [colorizeSession] = useState(() => ({
    loaded: false,
    mod: null as typeof import('../features/photo/colorizeClient') | null,
    loadPromise: null as Promise<typeof import('../features/photo/colorizeClient')> | null,
  }));
  const colorizeAbortRef = useRef<AbortController | null>(null);
  const colorizeSourceCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const colorizeLayerIdRef = useRef<string | null>(null);
  const colorizeImageKeyRef = useRef<string | null>(null);
  const colorizeTimerRef = useRef<number | null>(null);

  const loadColorizeClient = useCallback(async () => {
    if (colorizeSession.mod) return colorizeSession.mod;
    if (!colorizeSession.loadPromise) {
      colorizeSession.loaded = true;
      colorizeSession.loadPromise = import('../features/photo/colorizeClient').then((mod) => {
        colorizeSession.mod = mod;
        return mod;
      });
    }
    return colorizeSession.loadPromise;
  }, [colorizeSession]);

  // Automatic Scratch/Crack Detection + MI-GAN Repair state & lazy loader
  const [scratchRepair, setScratchRepair] = useState<ScratchRepairState>(DEFAULT_SCRATCH_REPAIR);
  const [scratchRepairStatus, setScratchRepairStatus] = useState<string | null>(null);
  const [scratchRepairBusy, setScratchRepairBusy] = useState(false);
  const [scratchRepairPreview, setScratchRepairPreview] = useState<{
    layerId: string;
    canvas: HTMLCanvasElement;
    tick: number;
  } | null>(null);
  const [scratchRepairSession] = useState(() => ({
    loaded: false,
    mod: null as typeof import('../features/photo/scratchRepairClient') | null,
    loadPromise: null as Promise<typeof import('../features/photo/scratchRepairClient')> | null,
  }));
  const scratchRepairAbortRef = useRef<AbortController | null>(null);
  const scratchRepairSourceCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const scratchRepairRepairedCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const scratchRepairMaskRef = useRef<{
    bytes: Uint8Array;
    width: number;
    height: number;
  } | null>(null);
  const scratchRepairLayerIdRef = useRef<string | null>(null);
  const scratchRepairTimerRef = useRef<number | null>(null);

  const loadScratchRepairClient = useCallback(async () => {
    if (scratchRepairSession.mod) return scratchRepairSession.mod;
    if (!scratchRepairSession.loadPromise) {
      scratchRepairSession.loaded = true;
      scratchRepairSession.loadPromise = import('../features/photo/scratchRepairClient').then(
        (mod) => {
          scratchRepairSession.mod = mod;
          return mod;
        },
      );
    }
    return scratchRepairSession.loadPromise;
  }, [scratchRepairSession]);

  // Sequential Auto-Restore Pipeline (Scratch Repair -> GFPGAN -> DDColor -> SPAN 2x)
  const [autoRestore, setAutoRestore] = useState<AutoRestoreState>(DEFAULT_AUTO_RESTORE);
  const [autoRestoreStatus, setAutoRestoreStatus] = useState<string | null>(null);
  const [autoRestoreBusy, setAutoRestoreBusy] = useState(false);
  const autoRestoreAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      samAbortRef.current?.abort();
      lamaAbortRef.current?.abort();
      depthAbortRef.current?.abort();
      upscaleAbortRef.current?.abort();
      colorizeAbortRef.current?.abort();
      scratchRepairAbortRef.current?.abort();
      autoRestoreAbortRef.current?.abort();
      if (samSessionState.mod) {
        samSessionState.mod.disposeSamWorker();
      } else if (samSessionState.loaded && samSessionState.loadPromise) {
        void samSessionState.loadPromise.then((mod) => mod.disposeSamWorker());
      }
      if (lamaSessionState.mod) {
        lamaSessionState.mod.disposeLamaWorker();
      } else if (lamaSessionState.loaded && lamaSessionState.loadPromise) {
        void lamaSessionState.loadPromise.then((mod) => mod.disposeLamaWorker());
      }
      if (depthSessionState.mod) {
        depthSessionState.mod.disposeDepthWorker();
      } else if (depthSessionState.loaded && depthSessionState.loadPromise) {
        void depthSessionState.loadPromise.then((mod) => mod.disposeDepthWorker());
      }
      if (upscaleSessionState.mod) {
        upscaleSessionState.mod.disposeUpscaleWorker();
      } else if (upscaleSessionState.loaded && upscaleSessionState.loadPromise) {
        void upscaleSessionState.loadPromise.then((mod) => mod.disposeUpscaleWorker());
      }
      if (colorizeSession.mod) {
        colorizeSession.mod.disposeColorizeWorker();
      } else if (colorizeSession.loaded && colorizeSession.loadPromise) {
        void colorizeSession.loadPromise.then((mod) => mod.disposeColorizeWorker());
      }
      if (scratchRepairSession.mod) {
        scratchRepairSession.mod.disposeScratchRepairWorker();
      } else if (scratchRepairSession.loaded && scratchRepairSession.loadPromise) {
        void scratchRepairSession.loadPromise.then((mod) => mod.disposeScratchRepairWorker());
      }
    };
  }, [
    samSessionState,
    lamaSessionState,
    depthSessionState,
    upscaleSessionState,
    colorizeSession,
    scratchRepairSession,
  ]);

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

  const skyLayer = useMemo<ImageLayer | null>(
    () =>
      (state.layers.find(
        (l): l is ImageLayer => l.kind === 'image' && Boolean((l as ImageLayer).skyConfig),
      ) as ImageLayer | undefined) ?? null,
    [state.layers],
  );

  const targetImageLayer = useMemo<ImageLayer | null>(() => {
    if (selectedLayer?.kind === 'image' && !(selectedLayer as ImageLayer).skyConfig) {
      return selectedLayer;
    }
    if (selectedLayer?.kind === 'image' && (selectedLayer as ImageLayer).skyConfig) {
      const targetId = (selectedLayer as ImageLayer).skyConfig?.targetLayerId;
      const linked = state.layers.find(
        (l): l is ImageLayer => l.kind === 'image' && l.id === targetId,
      );
      if (linked) return linked;
    }
    for (let i = state.layers.length - 1; i >= 0; i--) {
      const l = state.layers[i];
      if (l.kind === 'image' && !(l as ImageLayer).skyConfig && l.name !== 'Backdrop') {
        return l as ImageLayer;
      }
    }
    for (let i = state.layers.length - 1; i >= 0; i--) {
      if (state.layers[i].kind === 'image') return state.layers[i] as ImageLayer;
    }
    return null;
  }, [selectedLayer, state.layers]);

  const [originalSrcByLayer, setOriginalSrcByLayer] = useState<Record<string, string>>({});
  useEffect(() => {
    if (!targetImageLayer?.id || !targetImageLayer.src) return;
    setOriginalSrcByLayer((prev) => {
      if (prev[targetImageLayer.id]) return prev;
      return { ...prev, [targetImageLayer.id]: targetImageLayer.src };
    });
  }, [targetImageLayer?.id, targetImageLayer?.src]);

  const originalImageSrc = targetImageLayer
    ? (originalSrcByLayer[targetImageLayer.id] ?? targetImageLayer.src)
    : undefined;

  const stateRef = useRef(state);
  stateRef.current = state;
  const pastRef = useRef(past);
  pastRef.current = past;
  const futureRef = useRef(future);
  futureRef.current = future;

  // ============================================================
  // Undo / Redo History Engine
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
  // Layer CRUD & Stack Operations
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
        const target = prev.layers[idx];
        const skyTargetId =
          target?.kind === 'image' ? (target as ImageLayer).skyConfig?.targetLayerId : undefined;
        const next = prev.layers
          .filter((l) => l.id !== id)
          .map((l) =>
            skyTargetId && l.id === skyTargetId && l.kind === 'image'
              ? { ...l, skyForegroundMatch: null }
              : l,
          );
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

  const handleAddAdjustmentLayer = useCallback(() => {
    const adjLayer: AdjustmentLayer = {
      id: createLayerId('adj'),
      name: `Adjustment ${state.layers.length + 1}`,
      kind: 'adjustment',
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
      adjustments: { contrast: 12, vibrance: 10 },
      activeLut: null,
    };
    commitDocChange((prev) => ({
      ...prev,
      layers: [...prev.layers, adjLayer],
      selectedLayerId: adjLayer.id,
    }));
    setRightCollapsed(false);
    showToast('Added Adjustment Layer.');
  }, [state.layers.length, state.docWidth, state.docHeight, commitDocChange, showToast]);

  const handleToggleClippingMask = useCallback(
    (id: string) => {
      const target = state.layers.find((l) => l.id === id);
      if (!target) return;
      handleUpdateLayer(id, { clippedToBelow: !target.clippedToBelow });
      showToast(
        !target.clippedToBelow ? 'Clipping Mask enabled.' : 'Clipping Mask released.',
      );
    },
    [state.layers, handleUpdateLayer, showToast],
  );

  const handleFlattenLayers = useCallback(async () => {
    await ensureDocumentFontsLoaded(state.layers);
    const dataUrl = stageRef.current?.exportImage({
      mime: 'image/png',
      quality: 1,
      pixelRatio: 1,
    });
    if (!dataUrl) return;
    const flatLayer: ImageLayer = {
      id: createLayerId('img'),
      name: 'Flattened Image',
      kind: 'image',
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
      src: dataUrl,
      naturalWidth: state.docWidth,
      naturalHeight: state.docHeight,
    };
    commitDocChange((prev) => ({
      ...prev,
      layers: [flatLayer],
      selectedLayerId: flatLayer.id,
      adjustments: { ...DEFAULT_ADJUSTMENTS },
      activePresetId: null,
    }));
    showToast('Flattened all layers into a single image.');
  }, [state.layers, state.docWidth, state.docHeight, commitDocChange, showToast]);

  const handleMergeDown = useCallback(
    (id: string) => {
      const idx = state.layers.findIndex((l) => l.id === id);
      if (idx <= 0) {
        showToast('Select a layer above another layer to Merge Down.');
        return;
      }
      void handleFlattenLayers();
    },
    [state.layers, handleFlattenLayers, showToast],
  );

  // ============================================================
  // Transform / Edit Tools: Auto-Fix, Crop, Rotate, Flip, Straighten, Resize, Skew
  // ============================================================

  const handleAutoFix = useCallback(async () => {
    if (!targetImageLayer) {
      showToast('Import an image layer first.');
      return;
    }
    try {
      const img = await loadHtmlImage(targetImageLayer.src);
      const autoAdj = computeAutoFixAdjustments(img);
      const targetId = targetImageLayer.id;
      setShowBefore(false);
      commitDocChange((prev) => ({
        ...prev,
        layers: prev.layers.map((l) =>
          l.id === targetId && l.kind === 'image'
            ? { ...l, adjustments: { ...(l.adjustments ?? {}), ...autoAdj } }
            : l,
        ),
      }));
      showToast('Applied Auto-Fix (auto-levels, contrast & vibrance).');
    } catch {
      showToast('Could not analyze image for Auto-Fix.');
    }
  }, [targetImageLayer, commitDocChange, showToast]);

  const handleStartCrop = useCallback(() => {
    expandAbortRef.current?.abort();
    setExpandActive(false);
    setExpandPadding(null);
    setExpandStatus(null);
    setActiveTool('select');
    setLeftTab('transform');
    setLeftCollapsed(false);
    const padX = Math.round(state.docWidth * 0.08);
    const padY = Math.round(state.docHeight * 0.08);
    setCropAspect('free');
    setCropRect({
      x: padX,
      y: padY,
      width: Math.max(64, state.docWidth - padX * 2),
      height: Math.max(64, state.docHeight - padY * 2),
    });
  }, [state.docWidth, state.docHeight]);

  const handleChangeCropAspect = useCallback(
    (aspect: CropAspectPreset) => {
      setCropAspect(aspect);
      const ratio = getAspectRatioValue(aspect);
      if (!ratio || !cropRect) return;
      let w = cropRect.width;
      let h = Math.round(w / ratio);
      if (h > state.docHeight) {
        h = state.docHeight;
        w = Math.round(h * ratio);
      }
      if (w > state.docWidth) {
        w = state.docWidth;
        h = Math.round(w / ratio);
      }
      setCropRect({
        x: Math.round((state.docWidth - w) / 2),
        y: Math.round((state.docHeight - h) / 2),
        width: Math.max(32, w),
        height: Math.max(32, h),
      });
    },
    [cropRect, state.docWidth, state.docHeight],
  );

  const handleApplyCrop = useCallback(() => {
    if (!cropRect) return;
    const { x, y, width, height } = cropRect;
    setCropRect(null);
    commitDocChange((prev) => ({
      ...prev,
      docWidth: width,
      docHeight: height,
      layers: prev.layers.map((l) => ({
        ...l,
        x: Math.round(l.x - x),
        y: Math.round(l.y - y),
      })),
    }));
    window.requestAnimationFrame(() => stageRef.current?.fitToScreen(width, height));
    showToast(`Cropped canvas to ${width} × ${height}px.`);
  }, [cropRect, commitDocChange, showToast]);

  const handleCancelExpand = useCallback(() => {
    expandAbortRef.current?.abort();
    expandAbortRef.current = null;
    setExpandBusy(false);
    setExpandActive(false);
    setExpandPadding(null);
    setExpandStatus(null);
  }, []);

  const handleSelectExpandPreset = useCallback(
    (preset: CanvasExpandPreset) => {
      setExpandPreset(preset);
      setCropRect(null);
      setExpandActive(true);
      setExpandStatus(null);
      const baseW = targetImageLayer?.naturalWidth || state.docWidth;
      const baseH = targetImageLayer?.naturalHeight || state.docHeight;
      void loadCanvasExpand().then((mod) => {
        setExpandPadding(mod.computeCanvasExpandPadding(baseW, baseH, preset));
      });
    },
    [loadCanvasExpand, state.docHeight, state.docWidth, targetImageLayer],
  );

  const handleToggleExpand = useCallback(
    (nextActive?: boolean) => {
      const active = typeof nextActive === 'boolean' ? nextActive : !expandActive;
      if (!active) {
        handleCancelExpand();
        return;
      }
      setCropRect(null);
      setExpandActive(true);
      setExpandStatus(null);
      const baseW = targetImageLayer?.naturalWidth || state.docWidth;
      const baseH = targetImageLayer?.naturalHeight || state.docHeight;
      void loadCanvasExpand().then((mod) => {
        setExpandPadding(mod.computeCanvasExpandPadding(baseW, baseH, expandPreset));
      });
    },
    [
      expandActive,
      expandPreset,
      handleCancelExpand,
      loadCanvasExpand,
      state.docHeight,
      state.docWidth,
      targetImageLayer,
    ],
  );

  const handleRunCanvasExpand = useCallback(
    async (layerId?: string, expansionOverride?: CanvasExpandPadding) => {
      const target =
        (layerId
          ? state.layers.find((l): l is ImageLayer => l.id === layerId && l.kind === 'image')
          : null) ?? targetImageLayer;
      if (!target || expandBusy) return;

      expandAbortRef.current?.abort();
      const controller = new AbortController();
      expandAbortRef.current = controller;

      setExpandBusy(true);
      setExpandStatus(
        lamaSessionState.loaded
          ? 'Extending background...'
          : 'Preparing Background Extend (one-time)...',
      );

      try {
        const [expandMod, img] = await Promise.all([
          loadCanvasExpand(),
          loadHtmlImage(target.src),
        ]);
        if (controller.signal.aborted) return;

        const srcW = Math.max(1, img.naturalWidth || img.width || target.naturalWidth || 1);
        const srcH = Math.max(1, img.naturalHeight || img.height || target.naturalHeight || 1);

        const expansion =
          expansionOverride ??
          expandPadding ??
          expandMod.computeCanvasExpandPadding(srcW, srcH, expandPreset);

        if (!expandMod.hasNonZeroExpansion(expansion)) {
          setExpandBusy(false);
          setExpandStatus(null);
          showToast('Canvas is already at max size for this preset.');
          return;
        }

        const srcCanvas = document.createElement('canvas');
        srcCanvas.width = srcW;
        srcCanvas.height = srcH;
        const sctx = srcCanvas.getContext('2d');
        if (!sctx) throw new Error('Canvas 2D context unavailable for Background Extend.');
        sctx.drawImage(img, 0, 0, srcW, srcH);

        let outCanvas: HTMLCanvasElement;
        let usedFallback = false;

        try {
          const lama = await loadLamaClient();
          if (controller.signal.aborted) return;

          const res = await expandMod.runCanvasExpandWithLama(srcCanvas, expansion, {
            inpaint: lama.inpaintWithLama,
            onProgress: (msg, backend) => {
              if (controller.signal.aborted) return;
              setExpandStatus(msg);
              if (backend) {
                setActiveAiBackend(`LaMa · ${backend.toUpperCase()}`);
              }
            },
            signal: controller.signal,
            featherPx: 10,
          });
          if (controller.signal.aborted) return;
          outCanvas = res.canvas;
          setActiveAiBackend(`LaMa · ${res.backend.toUpperCase()}`);
        } catch (lamaErr) {
          if (lamaErr instanceof Error && lamaErr.name === 'AbortError') return;
          console.warn('LaMa Background Extend failed, using edge blend fallback:', lamaErr);
          usedFallback = true;
          setExpandStatus('Background Extend offline — used edge blend');
          outCanvas = expandMod.applyExpandedFallbackBlend(srcCanvas, expansion);
        }

        const newNatW = outCanvas.width;
        const newNatH = outCanvas.height;
        const dataUrl = outCanvas.toDataURL('image/png');

        const scaleX = target.width / Math.max(1, srcW);
        const scaleY = target.height / Math.max(1, srcH);
        const padLeftDoc = Math.round(expansion.left * scaleX);
        const padRightDoc = Math.round(expansion.right * scaleX);
        const padTopDoc = Math.round(expansion.top * scaleY);
        const padBottomDoc = Math.round(expansion.bottom * scaleY);

        let finalDocW = state.docWidth + padLeftDoc + padRightDoc;
        let finalDocH = state.docHeight + padTopDoc + padBottomDoc;

        commitDocChange((prev) => {
          finalDocW = Math.max(1, prev.docWidth + padLeftDoc + padRightDoc);
          finalDocH = Math.max(1, prev.docHeight + padTopDoc + padBottomDoc);
          return {
            ...prev,
            docWidth: finalDocW,
            docHeight: finalDocH,
            layers: prev.layers.map((l) => {
              if (l.id === target.id && l.kind === 'image') {
                return {
                  ...l,
                  src: dataUrl,
                  naturalWidth: newNatW,
                  naturalHeight: newNatH,
                  width: Math.max(1, l.width + padLeftDoc + padRightDoc),
                  height: Math.max(1, l.height + padTopDoc + padBottomDoc),
                };
              }
              return {
                ...l,
                x: Math.round(l.x + padLeftDoc),
                y: Math.round(l.y + padTopDoc),
              };
            }),
          };
        });

        setExpandActive(false);
        setExpandPadding(null);
        void samSessionState.mod?.clearSamImageCache();
        window.requestAnimationFrame(() =>
          stageRef.current?.fitToScreen(finalDocW, finalDocH),
        );
        if (usedFallback) {
          showToast(`Extended background to ${newNatW} × ${newNatH}px (offline edge blend).`);
        } else {
          setExpandStatus(null);
          showToast(`Extended background to ${newNatW} × ${newNatH}px.`);
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        console.error('Background Extend failed:', err);
        setExpandStatus(null);
        showToast(err instanceof Error ? err.message : 'Background Extend failed.');
      } finally {
        if (!controller.signal.aborted) {
          setExpandBusy(false);
        }
      }
    },
    [
      commitDocChange,
      expandBusy,
      expandPadding,
      expandPreset,
      lamaSessionState.loaded,
      loadCanvasExpand,
      loadLamaClient,
      samSessionState,
      showToast,
      state.docHeight,
      state.docWidth,
      state.layers,
      targetImageLayer,
    ],
  );

  const handleDismissAutopilot = useCallback(() => {
    setAutopilotReport(null);
    setAutopilotLightApplied(false);
  }, []);

  const handleRunAutopilot = useCallback(async () => {
    if (!targetImageLayer || autopilotBusy) return;
    setAutopilotBusy(true);
    try {
      const [mod, img] = await Promise.all([
        loadPhotoAutopilot(),
        loadHtmlImage(targetImageLayer.src),
      ]);
      const naturalW = Math.max(1, img.naturalWidth || img.width || targetImageLayer.naturalWidth || 1);
      const naturalH = Math.max(1, img.naturalHeight || img.height || targetImageLayer.naturalHeight || 1);

      const maxSample = 256;
      const scale = Math.max(naturalW, naturalH) > maxSample
        ? maxSample / Math.max(naturalW, naturalH)
        : 1;
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(8, Math.round(naturalW * scale));
      canvas.height = Math.max(8, Math.round(naturalH * scale));
      const ctx = canvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) throw new Error('Canvas 2D context unavailable for Autopilot.');
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

      const report = mod.analyzePhotoForAutopilot(canvas, naturalW, naturalH);
      setAutopilotReport(report);
      setAutopilotLightApplied(false);
    } catch (err) {
      console.error('Autopilot analysis failed:', err);
      showToast(err instanceof Error ? err.message : 'Autopilot analysis failed.');
    } finally {
      setAutopilotBusy(false);
    }
  }, [autopilotBusy, loadPhotoAutopilot, showToast, targetImageLayer]);

  const handleApplyAutopilotLight = useCallback(() => {
    if (!targetImageLayer || !autopilotReport || !autopilotReport.hasLightSuggestions) return;
    const targetId = targetImageLayer.id;
    const patch = autopilotReport.lightAdjustments;
    commitDocChange((prev) => ({
      ...prev,
      layers: prev.layers.map((l) => {
        if (l.id !== targetId || l.kind !== 'image') return l;
        return {
          ...l,
          adjustments: { ...(l.adjustments ?? {}), ...patch },
        };
      }),
    }));
    setAutopilotLightApplied(true);
    showToast('Autopilot Light Balance applied.');
  }, [autopilotReport, commitDocChange, showToast, targetImageLayer]);

  const handleRotate90 = useCallback(
    (dir: -1 | 1) => {
      const target = selectedLayer ?? targetImageLayer;
      if (!target || target.kind === 'adjustment') return;
      const nextRot = (target.rotation + dir * 90 + 360) % 360;
      handleUpdateLayer(target.id, { rotation: nextRot });
      showToast(`Rotated ${dir > 0 ? '90° CW' : '90° CCW'}.`);
    },
    [selectedLayer, targetImageLayer, handleUpdateLayer, showToast],
  );

  const handleFlip = useCallback(
    (axis: 'x' | 'y') => {
      const target = selectedLayer ?? targetImageLayer;
      if (!target || target.kind === 'adjustment') return;
      handleUpdateLayer(
        target.id,
        axis === 'x' ? { flipX: !target.flipX } : { flipY: !target.flipY },
      );
      showToast(`Flipped ${axis === 'x' ? 'horizontally' : 'vertically'}.`);
    },
    [selectedLayer, targetImageLayer, handleUpdateLayer, showToast],
  );

  const handleApplyStraighten = useCallback(() => {
    const target = targetImageLayer;
    if (!target || Math.abs(straightenDeg) < 0.05) return;
    const nextRot = Math.round((target.rotation + straightenDeg) * 10) / 10;
    setStraightenDeg(0);
    handleUpdateLayer(target.id, { rotation: nextRot });
    showToast(`Applied straighten (${straightenDeg.toFixed(1)}°).`);
  }, [targetImageLayer, straightenDeg, handleUpdateLayer, showToast]);

  const handleAutoLevelHorizon = useCallback(async () => {
    const target = targetImageLayer;
    if (!target) return;
    try {
      const [{ estimateHorizonAngleDeg }, img] = await Promise.all([
        import('../features/photo/autoLevelHorizon'),
        loadHtmlImage(target.src),
      ]);
      const { angleDeg } = estimateHorizonAngleDeg(img);
      if (Math.abs(angleDeg) < 0.2) {
        showToast('Horizon is already level.');
        return;
      }
      const nextRot = Math.round((target.rotation + angleDeg) * 10) / 10;
      setStraightenDeg(0);
      handleUpdateLayer(target.id, { rotation: nextRot }, true);
      showToast(`Auto-leveled ${angleDeg > 0 ? '+' : ''}${angleDeg.toFixed(1)}°.`);
    } catch (err) {
      console.error('Auto-Level Horizon failed:', err);
      showToast('Auto-Level failed.');
    }
  }, [targetImageLayer, handleUpdateLayer, showToast]);

  const handleResampleResize = useCallback(
    (newW: number, newH: number) => {
      const clampedW = Math.max(64, Math.min(8192, Math.round(newW)));
      const clampedH = Math.max(64, Math.min(8192, Math.round(newH)));
      const sx = clampedW / Math.max(1, state.docWidth);
      const sy = clampedH / Math.max(1, state.docHeight);
      commitDocChange((prev) => ({
        ...prev,
        docWidth: clampedW,
        docHeight: clampedH,
        layers: prev.layers.map((l) => {
          const base = {
            ...l,
            x: Math.round(l.x * sx),
            y: Math.round(l.y * sy),
            width: Math.max(8, Math.round(l.width * sx)),
            height: Math.max(8, Math.round(l.height * sy)),
          };
          if (l.kind === 'text') {
            return {
              ...base,
              fontSize: Math.max(8, Math.round(l.fontSize * Math.min(sx, sy))),
            };
          }
          return base;
        }),
      }));
      window.requestAnimationFrame(() => stageRef.current?.fitToScreen(clampedW, clampedH));
      showToast(`Resized canvas to ${clampedW} × ${clampedH}px.`);
    },
    [state.docWidth, state.docHeight, commitDocChange, showToast],
  );

  const handleUpdateSkew = useCallback(
    (skewX: number, skewY: number) => {
      const target = selectedLayer ?? targetImageLayer;
      if (!target || target.kind === 'adjustment') return;
      handleUpdateLayer(target.id, { skewX, skewY }, false);
    },
    [selectedLayer, targetImageLayer, handleUpdateLayer],
  );

  // ============================================================
  // Retouching & Background Removal
  // ============================================================

  const handleCommitRetouchImage = useCallback(
    (layerId: string, dataUrl: string, w: number, h: number) => {
      handleUpdateLayer(layerId, { src: dataUrl, naturalWidth: w, naturalHeight: h }, true);
    },
    [handleUpdateLayer],
  );

  const handleDeleteMagicSelection = useCallback(async () => {
    if (!magicSelection || !targetImageLayer) return;
    const img = await loadHtmlImage(targetImageLayer.src);
    const c = document.createElement('canvas');
    c.width = img.naturalWidth || targetImageLayer.naturalWidth;
    c.height = img.naturalHeight || targetImageLayer.naturalHeight;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;
    ctx.drawImage(img, 0, 0, c.width, c.height);
    const nextUrl = deleteMagicWandSelection(c, magicSelection);
    setMagicSelection(null);
    handleUpdateLayer(targetImageLayer.id, { src: nextUrl }, true);
    showToast('Deleted selected pixels.');
  }, [magicSelection, targetImageLayer, handleUpdateLayer, showToast]);

  const handleMaskMagicSelection = useCallback(
    (keepSelected: boolean) => {
      if (!magicSelection || !targetImageLayer) return;
      const maskDataUrl = selectionToMaskDataUrl(magicSelection, keepSelected);
      setMagicSelection(null);
      handleUpdateLayer(
        targetImageLayer.id,
        {
          mask: {
            enabled: true,
            inverted: false,
            feather: 1,
            maskDataUrl,
            width: magicSelection.width,
            height: magicSelection.height,
          },
        },
        true,
      );
      showToast(keepSelected ? 'Masked to selection.' : 'Masked out selection.');
    },
    [magicSelection, targetImageLayer, handleUpdateLayer, showToast],
  );

  const handleClearSmartSelect = useCallback(() => {
    samAbortRef.current?.abort();
    samAbortRef.current = null;
    samSessionState.mod?.cancelPendingSamRequests();
    smartSelectSourceCanvasRef.current = null;
    setSmartSelectMaskCanvas(null);
    setSmartSelectOverlayCanvas(null);
    setSmartSelectPoints([]);
    setSmartSelectLayerId(null);
    setSmartSelectBusy(false);
    setObjectRemovalStatus(null);
  }, [samSessionState]);

  // Cancel pending SAM work & clear worker image embedding cache when switching photos/layers
  useEffect(() => {
    if (!samSessionState.loaded) return;
    samAbortRef.current?.abort();
    samAbortRef.current = null;
    smartSelectSourceCanvasRef.current = null;
    samSessionState.mod?.cancelPendingSamRequests();
    void samSessionState.mod?.clearSamImageCache();
  }, [activePhotoId, targetImageLayer?.id, targetImageLayer?.src, samSessionState]);

  const handleRefineSmartSelectMask = useCallback(
    (layerId: string, nextMaskCanvas: HTMLCanvasElement) => {
      setSmartSelectLayerId(layerId);
      setSmartSelectMaskCanvas(nextMaskCanvas);
      setSmartSelectOverlayCanvas(buildSmartSelectOverlayCanvas(nextMaskCanvas));
    },
    [],
  );

  const handleChangeObjectRemovalMode = useCallback(
    (mode: ObjectRemovalMode) => {
      setObjectRemovalMode(mode);
      if (mode !== 'click') {
        // Abort any in-flight SAM warmup/decode, but keep an existing clicked mask
        // so the user can paint/erase tiny missed edges in Brush mode before hitting Remove.
        samAbortRef.current?.abort();
        samAbortRef.current = null;
        samSessionState.mod?.cancelPendingSamRequests();
        setSmartSelectBusy(false);
        if (!smartSelectMaskCanvas) {
          setObjectRemovalStatus(null);
        }
        return;
      }
      // Lazily warm up SlimSAM only when user explicitly selects Click mode
      const controller = new AbortController();
      samAbortRef.current?.abort();
      samAbortRef.current = controller;
      setObjectRemovalStatus('Preparing smart select (one-time)...');
      void loadSamClient()
        .then((sam) =>
          sam.warmupSam(
            (p) => {
              if (!controller.signal.aborted) {
                setObjectRemovalStatus(p.message);
              }
            },
            controller.signal,
          ),
        )
        .then((res) => {
          if (!controller.signal.aborted) {
            setActiveAiBackend(`SlimSAM · ${res.backend.toUpperCase()}`);
            setObjectRemovalStatus(null);
          }
        })
        .catch((err) => {
          if (err instanceof Error && err.name === 'AbortError') return;
          setObjectRemovalStatus(null);
        });
    },
    [loadSamClient, samSessionState, smartSelectMaskCanvas],
  );

  const handleRunObjectRemoval = useCallback(
    async (
      layerId: string,
      sourceCanvas: HTMLCanvasElement,
      maskCanvas: HTMLCanvasElement,
    ) => {
      lamaAbortRef.current?.abort();
      const controller = new AbortController();
      lamaAbortRef.current = controller;

      try {
        setSmartSelectBusy(true);
        setObjectRemovalStatus(
          lamaSessionState.loaded
            ? 'Removing object...'
            : 'Preparing AI Remove (one-time)...',
        );

        let resultCanvas: HTMLCanvasElement;
        try {
          const lama = await loadLamaClient();
          if (controller.signal.aborted) return;

          const lamaResult = await lama.inpaintWithLama(
            sourceCanvas,
            maskCanvas,
            (p) => {
              if (controller.signal.aborted) return;
              setObjectRemovalStatus(p.message);
              if (p.backend) {
                setActiveAiBackend(`LaMa · ${p.backend.toUpperCase()}`);
              }
            },
            { signal: controller.signal },
          );
          if (controller.signal.aborted) return;

          resultCanvas = lamaResult.canvas;
          setActiveAiBackend(`LaMa · ${lamaResult.backend.toUpperCase()}`);
        } catch (lamaErr) {
          if (lamaErr instanceof Error && lamaErr.name === 'AbortError') return;
          console.warn('LaMa ONNX inpaint failed, falling back to local patch removal:', lamaErr);
          setObjectRemovalStatus('Removing object...');
          resultCanvas = applyMaskObjectRemoval(sourceCanvas, maskCanvas);
        }

        const dataUrl = resultCanvas.toDataURL('image/png');
        handleUpdateLayer(layerId, { src: dataUrl }, true);
        smartSelectSourceCanvasRef.current = null;
        setSmartSelectMaskCanvas(null);
        setSmartSelectOverlayCanvas(null);
        setSmartSelectPoints([]);
        setSmartSelectLayerId(null);
        void samSessionState.mod?.clearSamImageCache();
        showToast('Object removed.');
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        console.error('Object removal failed:', err);
        showToast(err instanceof Error ? err.message : 'Object removal failed.');
      } finally {
        if (!controller.signal.aborted) {
          setSmartSelectBusy(false);
          setObjectRemovalStatus(null);
        }
      }
    },
    [handleUpdateLayer, lamaSessionState, loadLamaClient, samSessionState, showToast],
  );

  const handleSmartSelectClick = useCallback(
    async (
      layerId: string,
      sourceCanvas: HTMLCanvasElement,
      normalizedX: number,
      normalizedY: number,
      isNegative: boolean,
    ) => {
      samAbortRef.current?.abort();
      const controller = new AbortController();
      samAbortRef.current = controller;

      const nextPoint: SmartSelectPoint = {
        x: normalizedX,
        y: normalizedY,
        label: isNegative ? 0 : 1,
      };
      const nextPoints =
        smartSelectLayerId === layerId ? [...smartSelectPoints, nextPoint] : [nextPoint];

      smartSelectSourceCanvasRef.current = sourceCanvas;
      setSmartSelectLayerId(layerId);
      setSmartSelectPoints(nextPoints);
      setSmartSelectBusy(true);
      setObjectRemovalStatus(
        samSessionState.loaded
          ? 'Detecting object...'
          : 'Preparing smart select (one-time)...',
      );

      try {
        const sam = await loadSamClient();
        if (controller.signal.aborted) return;

        const layer = state.layers.find(
          (l): l is ImageLayer => l.id === layerId && l.kind === 'image',
        );
        const srcSig = layer?.src
          ? `${layer.src.length}:${layer.src.slice(0, 48)}:${layer.src.slice(-48)}`
          : 'canvas';
        const imageKey = `${layerId}:${srcSig}`;

        const onProgress = (p: { message: string; backend?: 'webgpu' | 'wasm' }) => {
          if (controller.signal.aborted) return;
          setObjectRemovalStatus(p.message);
          if (p.backend) {
            setActiveAiBackend(`SlimSAM · ${p.backend.toUpperCase()}`);
          }
        };

        await sam.encodeImage(sourceCanvas, imageKey, onProgress, {
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;

        const maskCanvas = await sam.segmentAtPoints(nextPoints, onProgress, {
          imageKey,
          selectionGranularity: 'whole',
          dilateRadius: 3,
          featherRadius: 2,
          signal: controller.signal,
        });
        if (controller.signal.aborted) return;

        const overlayCanvas = buildSmartSelectOverlayCanvas(maskCanvas);
        setSmartSelectMaskCanvas(maskCanvas);
        setSmartSelectOverlayCanvas(overlayCanvas);
        setObjectRemovalStatus(null);
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        console.info('[Photo SmartSelect] backend=fallback:magic-wand', {
          points: nextPoints.length,
          isNegative,
          reason: err instanceof Error ? err.message : String(err),
        });
        const startX = Math.max(
          0,
          Math.min(sourceCanvas.width - 1, Math.round(normalizedX * sourceCanvas.width)),
        );
        const startY = Math.max(
          0,
          Math.min(sourceCanvas.height - 1, Math.round(normalizedY * sourceCanvas.height)),
        );
        const wand = computeMagicWandSelection(sourceCanvas, layerId, startX, startY, 36);
        if (wand && wand.pixelCount > 0) {
          const fallbackMask = document.createElement('canvas');
          fallbackMask.width = wand.width;
          fallbackMask.height = wand.height;
          const mctx = fallbackMask.getContext('2d', { willReadFrequently: true });
          if (mctx) {
            // Accumulate on top of existing clicked mask for this layer (left-click adds, Alt+Click subtracts)
            if (
              smartSelectLayerId === layerId &&
              smartSelectMaskCanvas &&
              smartSelectMaskCanvas.width === wand.width &&
              smartSelectMaskCanvas.height === wand.height
            ) {
              mctx.drawImage(smartSelectMaskCanvas, 0, 0);
            }
            const imgData = mctx.getImageData(0, 0, wand.width, wand.height);
            const d = imgData.data;
            const w = wand.width;
            const h = wand.height;
            const dilateR = isNegative ? 0 : 2;
            for (let y = 0; y < h; y += 1) {
              const row = y * w;
              for (let x = 0; x < w; x += 1) {
                if (!wand.mask[row + x]) continue;
                if (isNegative) {
                  const i = (row + x) * 4;
                  d[i] = 0;
                  d[i + 1] = 0;
                  d[i + 2] = 0;
                  d[i + 3] = 0;
                } else {
                  const y0 = Math.max(0, y - dilateR);
                  const y1 = Math.min(h - 1, y + dilateR);
                  const x0 = Math.max(0, x - dilateR);
                  const x1 = Math.min(w - 1, x + dilateR);
                  for (let ny = y0; ny <= y1; ny += 1) {
                    const nRow = ny * w;
                    for (let nx = x0; nx <= x1; nx += 1) {
                      const i = (nRow + nx) * 4;
                      d[i] = 255;
                      d[i + 1] = 255;
                      d[i + 2] = 255;
                      d[i + 3] = 255;
                    }
                  }
                }
              }
            }
            mctx.putImageData(imgData, 0, 0);
            const overlayCanvas = buildSmartSelectOverlayCanvas(fallbackMask);
            setSmartSelectMaskCanvas(fallbackMask);
            setSmartSelectOverlayCanvas(overlayCanvas);
            setObjectRemovalStatus('Smart select offline — basic select');
            return;
          }
        }
        setObjectRemovalStatus('Smart select offline — basic select');
      } finally {
        if (!controller.signal.aborted) {
          setSmartSelectBusy(false);
        }
      }
    },
    [
      loadSamClient,
      samSessionState,
      smartSelectLayerId,
      smartSelectMaskCanvas,
      smartSelectPoints,
      state.layers,
    ],
  );

  const handleConfirmSmartSelectRemoval = useCallback(async () => {
    if (!smartSelectLayerId || !smartSelectMaskCanvas || smartSelectBusy) return;
    let sourceCanvas = smartSelectSourceCanvasRef.current;
    if (!sourceCanvas) {
      const layer = state.layers.find(
        (l): l is ImageLayer => l.id === smartSelectLayerId && l.kind === 'image',
      );
      if (!layer) return;
      const img = await loadHtmlImage(layer.src);
      const c = document.createElement('canvas');
      c.width = img.naturalWidth || img.width || layer.naturalWidth || 1;
      c.height = img.naturalHeight || img.height || layer.naturalHeight || 1;
      const ctx = c.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(img, 0, 0, c.width, c.height);
      sourceCanvas = c;
    }
    await handleRunObjectRemoval(smartSelectLayerId, sourceCanvas, smartSelectMaskCanvas);
  }, [
    handleRunObjectRemoval,
    smartSelectBusy,
    smartSelectLayerId,
    smartSelectMaskCanvas,
    state.layers,
  ]);

  // Reset active Lens Blur & 3D Depth Relight previews when switching photos or layers
  useEffect(() => {
    depthAbortRef.current?.abort();
    depthAbortRef.current = null;
    lensBlurSourceCanvasRef.current = null;
    lensBlurLayerIdRef.current = null;
    lensBlurDepthRef.current = null;
    setLensBlurPreview(null);
    setLensBlurStatus(null);
    setLensBlurBusy(false);
    setLensBlur((cur) => (cur.enabled ? { ...cur, enabled: false } : cur));
    setDepthRelightPreview(null);
    setDepthRelightStatus(null);
    setDepthRelightBusy(false);
    setDepthRelight((cur) => (cur.enabled ? { ...cur, enabled: false } : cur));
  }, [activePhotoId, targetImageLayer?.id]);

  const renderLensBlurPreviewFromCache = useCallback(
    (nextCfg: LensBlurState) => {
      const sourceCanvas = lensBlurSourceCanvasRef.current;
      const depthMap = lensBlurDepthRef.current;
      const layerId = lensBlurLayerIdRef.current;
      const renderer = depthSessionState.renderer;
      if (!nextCfg.enabled || !sourceCanvas || !depthMap || !layerId || !renderer) {
        setLensBlurPreview(null);
        return;
      }
      const previewCanvas = renderer.renderLensBlurCanvas(
        sourceCanvas,
        depthMap,
        {
          blurStrength: nextCfg.blurStrength,
          focusDistance: nextCfg.focusDistance,
          focusRange: nextCfg.focusRange,
        },
        { maxDimension: 1080 },
      );
      setLensBlurPreview({ layerId, canvas: previewCanvas, tick: Date.now() });
    },
    [depthSessionState],
  );

  const renderDepthRelightPreviewFromCache = useCallback(
    (nextCfg: DepthRelightState) => {
      const sourceCanvas = lensBlurSourceCanvasRef.current;
      const depthMap = lensBlurDepthRef.current;
      const layerId = lensBlurLayerIdRef.current;
      const renderer = depthSessionState.relightRenderer;
      if (!nextCfg.enabled || !sourceCanvas || !depthMap || !layerId || !renderer) {
        setDepthRelightPreview(null);
        return;
      }
      const previewCanvas = renderer.renderDepthRelightCanvas(
        sourceCanvas,
        depthMap,
        nextCfg,
        { maxDimension: 1280, reuseCanvas: depthRelightPreviewCanvasRef.current },
      );
      depthRelightPreviewCanvasRef.current = previewCanvas;
      setDepthRelightPreview({ layerId, canvas: previewCanvas, tick: Date.now() });
    },
    [depthSessionState],
  );

  const handleToggleLensBlur = useCallback(
    async (enabled: boolean) => {
      if (!enabled) {
        depthAbortRef.current?.abort();
        depthAbortRef.current = null;
        setLensBlur((cur) => ({ ...cur, enabled: false }));
        setLensBlurPreview(null);
        setLensBlurStatus(null);
        setLensBlurBusy(false);
        setActiveTool((cur) => (cur === 'lens-focus-picker' ? 'select' : cur));
        return;
      }
      if (!targetImageLayer) return;

      // Turn off active 3D Relight preview cleanly while preserving shared depth cache
      setDepthRelight((cur) => (cur.enabled ? { ...cur, enabled: false } : cur));
      setDepthRelightPreview(null);
      setDepthRelightStatus(null);
      setDepthRelightBusy(false);

      depthAbortRef.current?.abort();
      const controller = new AbortController();
      depthAbortRef.current = controller;

      const srcSig = `${targetImageLayer.src.length}:${targetImageLayer.src.slice(0, 48)}:${targetImageLayer.src.slice(-48)}`;
      const imageKey = `${targetImageLayer.id}:${srcSig}`;
      const cachedDepth =
        lensBlurDepthRef.current?.imageKey === imageKey &&
        lensBlurLayerIdRef.current === targetImageLayer.id &&
        lensBlurSourceCanvasRef.current
          ? lensBlurDepthRef.current
          : null;

      const nextCfg: LensBlurState = { ...lensBlur, enabled: true };
      setLensBlur(nextCfg);
      setLensBlurBusy(!cachedDepth);
      setLensBlurStatus(
        cachedDepth
          ? null
          : depthSessionState.loaded
            ? 'Analyzing depth...'
            : 'Preparing lens blur (one-time)...',
      );

      try {
        if (cachedDepth && lensBlurSourceCanvasRef.current) {
          const renderer = await loadLensBlurRenderer();
          if (controller.signal.aborted) return;
          const previewCanvas = renderer.renderLensBlurCanvas(
            lensBlurSourceCanvasRef.current,
            cachedDepth,
            {
              blurStrength: nextCfg.blurStrength,
              focusDistance: nextCfg.focusDistance,
              focusRange: nextCfg.focusRange,
            },
            { maxDimension: 1080 },
          );
          setLensBlurPreview({
            layerId: targetImageLayer.id,
            canvas: previewCanvas,
            tick: Date.now(),
          });
          setLensBlurBusy(false);
          return;
        }

        const [depthClient, renderer, img] = await Promise.all([
          loadDepthClient(),
          loadLensBlurRenderer(),
          loadHtmlImage(targetImageLayer.src),
        ]);
        if (controller.signal.aborted) return;

        const srcCanvas = document.createElement('canvas');
        srcCanvas.width = img.naturalWidth || img.width || targetImageLayer.naturalWidth || 1;
        srcCanvas.height = img.naturalHeight || img.height || targetImageLayer.naturalHeight || 1;
        const sctx = srcCanvas.getContext('2d');
        if (!sctx) throw new Error('Canvas 2D context unavailable for Lens Blur.');
        sctx.drawImage(img, 0, 0, srcCanvas.width, srcCanvas.height);

        let depthRes: { depth: Float32Array; width: number; height: number; backend: string };
        try {
          const est = await depthClient.estimateDepthMap(
            srcCanvas,
            imageKey,
            (p) => {
              if (controller.signal.aborted) return;
              setLensBlurStatus(p.message);
              if (p.backend) {
                setActiveAiBackend(`Depth V2 · ${p.backend.toUpperCase()}`);
              }
            },
            { signal: controller.signal },
          );
          if (controller.signal.aborted) return;
          depthRes = est;
          setLensBlurStatus(null);
        } catch (depthErr) {
          if (depthErr instanceof Error && depthErr.name === 'AbortError') return;
          console.warn('Depth Anything V2 unavailable, falling back to radial depth:', depthErr);
          depthRes = depthClient.buildFallbackRadialDepthMap(srcCanvas.width, srcCanvas.height);
          setLensBlurStatus('Depth AI offline — radial bokeh');
        }

        lensBlurSourceCanvasRef.current = srcCanvas;
        lensBlurLayerIdRef.current = targetImageLayer.id;
        lensBlurDepthRef.current = {
          depth: depthRes.depth,
          width: depthRes.width,
          height: depthRes.height,
          imageKey,
        };

        const previewCanvas = renderer.renderLensBlurCanvas(
          srcCanvas,
          depthRes,
          {
            blurStrength: nextCfg.blurStrength,
            focusDistance: nextCfg.focusDistance,
            focusRange: nextCfg.focusRange,
          },
          { maxDimension: 1080 },
        );
        setLensBlurPreview({
          layerId: targetImageLayer.id,
          canvas: previewCanvas,
          tick: Date.now(),
        });
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        console.error('Lens Blur failed:', err);
        setLensBlur((cur) => ({ ...cur, enabled: false }));
        setLensBlurStatus(null);
        showToast(err instanceof Error ? err.message : 'Lens Blur failed.');
      } finally {
        if (!controller.signal.aborted) {
          setLensBlurBusy(false);
        }
      }
    },
    [
      depthSessionState.loaded,
      lensBlur,
      loadDepthClient,
      loadLensBlurRenderer,
      showToast,
      targetImageLayer,
    ],
  );

  const handleUpdateLensBlur = useCallback(
    (patch: Partial<LensBlurState>) => {
      setLensBlur((cur) => {
        const next = { ...cur, ...patch };
        if (next.enabled) {
          renderLensBlurPreviewFromCache(next);
        }
        return next;
      });
    },
    [renderLensBlurPreviewFromCache],
  );

  const handlePickLensFocusPoint = useCallback(
    (nx: number, ny: number) => {
      const depthMap = lensBlurDepthRef.current;
      const depthClient = depthSessionState.mod;
      if (!depthMap || !depthClient) return;
      const sampledFocus = depthClient.sampleFocusDistanceAtPoint(depthMap, nx, ny);
      setLensBlur((cur) => {
        const next: LensBlurState = {
          ...cur,
          enabled: true,
          focusDistance: sampledFocus,
          focusPoint: { x: nx, y: ny },
        };
        renderLensBlurPreviewFromCache(next);
        return next;
      });
      setActiveTool('select');
    },
    [depthSessionState, renderLensBlurPreviewFromCache],
  );

  const handleApplyLensBlur = useCallback(() => {
    const sourceCanvas = lensBlurSourceCanvasRef.current;
    const depthMap = lensBlurDepthRef.current;
    const layerId = lensBlurLayerIdRef.current;
    const renderer = depthSessionState.renderer;
    if (!sourceCanvas || !depthMap || !layerId || !renderer) return;

    const fullResCanvas = renderer.renderLensBlurCanvas(sourceCanvas, depthMap, {
      blurStrength: lensBlur.blurStrength,
      focusDistance: lensBlur.focusDistance,
      focusRange: lensBlur.focusRange,
    });
    const dataUrl = fullResCanvas.toDataURL('image/png');
    handleUpdateLayer(layerId, { src: dataUrl }, true);
    lensBlurSourceCanvasRef.current = null;
    lensBlurLayerIdRef.current = null;
    lensBlurDepthRef.current = null;
    setLensBlurPreview(null);
    setLensBlurStatus(null);
    setLensBlur((cur) => ({ ...cur, enabled: false, focusPoint: null }));
    setActiveTool((cur) => (cur === 'lens-focus-picker' ? 'select' : cur));
    showToast('Lens Blur applied.');
  }, [depthSessionState, handleUpdateLayer, lensBlur, showToast]);

  const handleResetLensBlur = useCallback(() => {
    const resetCfg: LensBlurState = { ...DEFAULT_LENS_BLUR, enabled: lensBlur.enabled };
    setLensBlur(resetCfg);
    if (resetCfg.enabled) {
      renderLensBlurPreviewFromCache(resetCfg);
    }
  }, [lensBlur.enabled, renderLensBlurPreviewFromCache]);

  const handleToggleDepthRelight = useCallback(
    async (enabled: boolean) => {
      if (!enabled) {
        depthAbortRef.current?.abort();
        depthAbortRef.current = null;
        setDepthRelight((cur) => ({ ...cur, enabled: false }));
        setDepthRelightPreview(null);
        setDepthRelightStatus(null);
        setDepthRelightBusy(false);
        return;
      }
      if (!targetImageLayer) return;

      // Turn off active Lens Blur preview cleanly while preserving shared depth cache
      setLensBlur((cur) => (cur.enabled ? { ...cur, enabled: false } : cur));
      setLensBlurPreview(null);
      setLensBlurStatus(null);
      setLensBlurBusy(false);
      setActiveTool((cur) => (cur === 'lens-focus-picker' ? 'select' : cur));

      depthAbortRef.current?.abort();
      const controller = new AbortController();
      depthAbortRef.current = controller;

      const srcSig = `${targetImageLayer.src.length}:${targetImageLayer.src.slice(0, 48)}:${targetImageLayer.src.slice(-48)}`;
      const imageKey = `${targetImageLayer.id}:${srcSig}`;
      const cachedDepth =
        lensBlurDepthRef.current?.imageKey === imageKey &&
        lensBlurLayerIdRef.current === targetImageLayer.id &&
        lensBlurSourceCanvasRef.current
          ? lensBlurDepthRef.current
          : null;

      const nextCfg: DepthRelightState = { ...depthRelight, enabled: true };
      setDepthRelight(nextCfg);
      setDepthRelightBusy(!cachedDepth);
      setDepthRelightStatus(
        cachedDepth
          ? null
          : depthSessionState.loaded
            ? 'Analyzing 3D Depth...'
            : 'Analyzing 3D Depth...',
      );

      try {
        if (cachedDepth && lensBlurSourceCanvasRef.current) {
          const renderer = await loadDepthRelightRenderer();
          if (controller.signal.aborted) return;
          const previewCanvas = renderer.renderDepthRelightCanvas(
            lensBlurSourceCanvasRef.current,
            cachedDepth,
            nextCfg,
            { maxDimension: 1280, reuseCanvas: depthRelightPreviewCanvasRef.current },
          );
          depthRelightPreviewCanvasRef.current = previewCanvas;
          setDepthRelightPreview({
            layerId: targetImageLayer.id,
            canvas: previewCanvas,
            tick: Date.now(),
          });
          setDepthRelightBusy(false);
          return;
        }

        const [depthClient, renderer, img] = await Promise.all([
          loadDepthClient(),
          loadDepthRelightRenderer(),
          loadHtmlImage(targetImageLayer.src),
        ]);
        if (controller.signal.aborted) return;

        const srcCanvas = document.createElement('canvas');
        srcCanvas.width = img.naturalWidth || img.width || targetImageLayer.naturalWidth || 1;
        srcCanvas.height = img.naturalHeight || img.height || targetImageLayer.naturalHeight || 1;
        const sctx = srcCanvas.getContext('2d');
        if (!sctx) throw new Error('Canvas 2D context unavailable for 3D Relight.');
        sctx.drawImage(img, 0, 0, srcCanvas.width, srcCanvas.height);

        let depthRes: { depth: Float32Array; width: number; height: number; backend: string };
        try {
          const est = await depthClient.estimateDepthMap(
            srcCanvas,
            imageKey,
            (p) => {
              if (controller.signal.aborted) return;
              setDepthRelightStatus(p.message);
              if (p.backend) {
                setActiveAiBackend(`Depth V2 · ${p.backend.toUpperCase()}`);
              }
            },
            { signal: controller.signal },
          );
          if (controller.signal.aborted) return;
          depthRes = est;
          setDepthRelightStatus(null);
        } catch (depthErr) {
          if (depthErr instanceof Error && depthErr.name === 'AbortError') return;
          console.warn('Depth Anything V2 unavailable, falling back to radial depth:', depthErr);
          depthRes = depthClient.buildFallbackRadialDepthMap(srcCanvas.width, srcCanvas.height);
          setDepthRelightStatus('Depth AI offline — studio fallback');
        }

        lensBlurSourceCanvasRef.current = srcCanvas;
        lensBlurLayerIdRef.current = targetImageLayer.id;
        lensBlurDepthRef.current = {
          depth: depthRes.depth,
          width: depthRes.width,
          height: depthRes.height,
          imageKey,
        };

        const previewCanvas = renderer.renderDepthRelightCanvas(
          srcCanvas,
          depthRes,
          nextCfg,
          { maxDimension: 1280, reuseCanvas: depthRelightPreviewCanvasRef.current },
        );
        depthRelightPreviewCanvasRef.current = previewCanvas;
        setDepthRelightPreview({
          layerId: targetImageLayer.id,
          canvas: previewCanvas,
          tick: Date.now(),
        });
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        console.error('3D Depth Relight failed:', err);
        setDepthRelight((cur) => ({ ...cur, enabled: false }));
        setDepthRelightStatus(null);
        showToast(err instanceof Error ? err.message : '3D Relight failed.');
      } finally {
        if (!controller.signal.aborted) {
          setDepthRelightBusy(false);
        }
      }
    },
    [
      depthRelight,
      depthSessionState.loaded,
      loadDepthClient,
      loadDepthRelightRenderer,
      showToast,
      targetImageLayer,
    ],
  );

  const handleUpdateDepthRelight = useCallback(
    (patch: Partial<DepthRelightState>) => {
      setDepthRelight((cur) => {
        const next = { ...cur, ...patch };
        if (next.enabled) {
          renderDepthRelightPreviewFromCache(next);
        }
        return next;
      });
    },
    [renderDepthRelightPreviewFromCache],
  );

  const handleResetDepthRelight = useCallback(() => {
    const resetCfg: DepthRelightState = {
      ...DEFAULT_DEPTH_RELIGHT,
      enabled: depthRelight.enabled,
    };
    setDepthRelight(resetCfg);
    if (resetCfg.enabled) {
      renderDepthRelightPreviewFromCache(resetCfg);
    }
  }, [depthRelight.enabled, renderDepthRelightPreviewFromCache]);

  const handleApplyDepthRelight = useCallback(() => {
    const sourceCanvas = lensBlurSourceCanvasRef.current;
    const depthMap = lensBlurDepthRef.current;
    const layerId = lensBlurLayerIdRef.current;
    const renderer = depthSessionState.relightRenderer;
    if (!sourceCanvas || !depthMap || !layerId || !renderer) return;

    const fullResCanvas = renderer.renderDepthRelightCanvas(sourceCanvas, depthMap, depthRelight, {
      maxDimension: 2560,
    });
    const dataUrl = fullResCanvas.toDataURL('image/png');
    handleUpdateLayer(layerId, { src: dataUrl }, true);
    lensBlurSourceCanvasRef.current = null;
    lensBlurLayerIdRef.current = null;
    lensBlurDepthRef.current = null;
    setDepthRelightPreview(null);
    setDepthRelightStatus(null);
    setDepthRelight((cur) => ({ ...cur, enabled: false }));
    showToast('3D Relight applied.');
  }, [depthRelight, depthSessionState, handleUpdateLayer, showToast]);

  // Reset active Face Recovery & AI Denoise previews when switching photos or layers
  useEffect(() => {
    if (faceRestoreTimerRef.current) {
      window.clearTimeout(faceRestoreTimerRef.current);
      faceRestoreTimerRef.current = null;
    }
    faceRestoreAbortRef.current?.abort();
    faceRestoreAbortRef.current = null;
    faceRestoreSourceCanvasRef.current = null;
    faceRestoreLayerIdRef.current = null;
    faceRestoreImageKeyRef.current = null;
    setFaceRestorePreview(null);
    setFaceRestoreStatus(null);
    setFaceRestoreBusy(false);
    setFaceRestore((cur) =>
      cur.enabled || cur.detectedFaces > 0 ? { ...cur, enabled: false, detectedFaces: 0 } : cur,
    );

    if (denoiseTimerRef.current) {
      window.clearTimeout(denoiseTimerRef.current);
      denoiseTimerRef.current = null;
    }
    denoiseAbortRef.current?.abort();
    denoiseAbortRef.current = null;
    denoiseSession.mod?.cancelPendingDenoiseRequests();
    denoiseSourceCanvasRef.current = null;
    denoiseLayerIdRef.current = null;
    setAiDenoisePreview(null);
    setAiDenoiseStatus(null);
    setAiDenoiseBusy(false);
    setAiDenoise((cur) => (cur.enabled ? { ...cur, enabled: false } : cur));

    if (colorizeTimerRef.current) {
      window.clearTimeout(colorizeTimerRef.current);
      colorizeTimerRef.current = null;
    }
    colorizeAbortRef.current?.abort();
    colorizeAbortRef.current = null;
    colorizeSession.mod?.cancelPendingColorizeRequests();
    colorizeSession.mod?.clearColorizeChromaCache();
    if (colorizeSourceCanvasRef.current) {
      colorizeSourceCanvasRef.current.width = 0;
      colorizeSourceCanvasRef.current.height = 0;
      colorizeSourceCanvasRef.current = null;
    }
    colorizeLayerIdRef.current = null;
    colorizeImageKeyRef.current = null;
    setColorizePreview(null);
    setColorizeStatus(null);
    setColorizeBusy(false);
    setColorize((cur) => (cur.enabled ? { ...cur, enabled: false } : cur));

    if (scratchRepairTimerRef.current) {
      window.clearTimeout(scratchRepairTimerRef.current);
      scratchRepairTimerRef.current = null;
    }
    scratchRepairAbortRef.current?.abort();
    scratchRepairAbortRef.current = null;
    scratchRepairSession.mod?.cancelPendingScratchRepairRequests();
    if (scratchRepairSourceCanvasRef.current) {
      scratchRepairSourceCanvasRef.current.width = 0;
      scratchRepairSourceCanvasRef.current.height = 0;
      scratchRepairSourceCanvasRef.current = null;
    }
    if (scratchRepairRepairedCanvasRef.current) {
      scratchRepairRepairedCanvasRef.current.width = 0;
      scratchRepairRepairedCanvasRef.current.height = 0;
      scratchRepairRepairedCanvasRef.current = null;
    }
    scratchRepairMaskRef.current = null;
    scratchRepairLayerIdRef.current = null;
    setScratchRepairPreview(null);
    setScratchRepairStatus(null);
    setScratchRepairBusy(false);
    setScratchRepair((cur) =>
      cur.enabled || cur.showMask ? { ...cur, enabled: false, showMask: false, coveragePct: 0, dirtyTiles: 0 } : cur,
    );

    autoRestoreAbortRef.current?.abort();
    autoRestoreAbortRef.current = null;
    setAutoRestoreBusy(false);
    setAutoRestoreStatus(null);
  }, [activePhotoId, colorizeSession, denoiseSession, scratchRepairSession, targetImageLayer?.id]);

  const runFaceRestorePreview = useCallback(
    async (cfg: FaceRestoreState, srcCanvas: HTMLCanvasElement, layerId: string, imageKey: string) => {
      faceRestoreAbortRef.current?.abort();
      const controller = new AbortController();
      faceRestoreAbortRef.current = controller;
      setFaceRestoreBusy(true);
      try {
        const client = await loadFaceRestoreClient();
        if (controller.signal.aborted) return;
        const res = await client.runFaceRecovery(srcCanvas, imageKey, {
          strength: cfg.strength,
          eyeCrispness: cfg.eyeCrispness,
          maxDimension: 1280,
          signal: controller.signal,
          onStatus: (msg) => {
            if (!controller.signal.aborted) setFaceRestoreStatus(msg);
          },
        });
        if (controller.signal.aborted) return;
        setFaceRestore((cur) => ({ ...cur, detectedFaces: res.detectedFaces }));
        if (res.detectedFaces === 0) {
          setFaceRestorePreview(null);
          setFaceRestoreStatus('No faces detected in this photo');
        } else {
          setFaceRestorePreview({ layerId, canvas: res.canvas, tick: Date.now() });
          setFaceRestoreStatus(res.usedFallback ? client.FACE_RESTORE_FALLBACK_NOTE : null);
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        console.error('Face Recovery failed:', err);
        setFaceRestoreStatus(err instanceof Error ? err.message : 'Face Recovery failed.');
      } finally {
        if (!controller.signal.aborted) {
          setFaceRestoreBusy(false);
        }
      }
    },
    [loadFaceRestoreClient],
  );

  const handleToggleFaceRestore = useCallback(
    async (enabled: boolean) => {
      if (!enabled) {
        if (faceRestoreTimerRef.current) {
          window.clearTimeout(faceRestoreTimerRef.current);
          faceRestoreTimerRef.current = null;
        }
        faceRestoreAbortRef.current?.abort();
        faceRestoreAbortRef.current = null;
        setFaceRestore((cur) => ({ ...cur, enabled: false }));
        setFaceRestorePreview(null);
        setFaceRestoreStatus(null);
        setFaceRestoreBusy(false);
        return;
      }
      if (!targetImageLayer) return;

      // Turn off competing live previews cleanly
      setLensBlur((cur) => (cur.enabled ? { ...cur, enabled: false } : cur));
      setLensBlurPreview(null);
      setDepthRelight((cur) => (cur.enabled ? { ...cur, enabled: false } : cur));
      setDepthRelightPreview(null);
      setAiDenoise((cur) => (cur.enabled ? { ...cur, enabled: false } : cur));
      setAiDenoisePreview(null);
      setColorize((cur) => (cur.enabled ? { ...cur, enabled: false } : cur));
      setColorizePreview(null);
      setScratchRepair((cur) => (cur.enabled ? { ...cur, enabled: false, showMask: false } : cur));
      setScratchRepairPreview(null);

      const nextCfg: FaceRestoreState = { ...faceRestore, enabled: true };
      setFaceRestore(nextCfg);
      setFaceRestoreBusy(true);
      setFaceRestoreStatus('Detecting faces...');

      try {
        const srcSig = `${targetImageLayer.src.length}:${targetImageLayer.src.slice(0, 48)}:${targetImageLayer.src.slice(-48)}`;
        const imageKey = `${targetImageLayer.id}:${srcSig}`;
        let srcCanvas = faceRestoreSourceCanvasRef.current;
        if (!srcCanvas || faceRestoreImageKeyRef.current !== imageKey) {
          const img = await loadHtmlImage(targetImageLayer.src);
          srcCanvas = document.createElement('canvas');
          srcCanvas.width = img.naturalWidth || img.width || targetImageLayer.naturalWidth || 1;
          srcCanvas.height = img.naturalHeight || img.height || targetImageLayer.naturalHeight || 1;
          const sctx = srcCanvas.getContext('2d');
          if (!sctx) throw new Error('Canvas 2D context unavailable for Face Recovery.');
          sctx.drawImage(img, 0, 0, srcCanvas.width, srcCanvas.height);
          faceRestoreSourceCanvasRef.current = srcCanvas;
          faceRestoreLayerIdRef.current = targetImageLayer.id;
          faceRestoreImageKeyRef.current = imageKey;
        }
        await runFaceRestorePreview(nextCfg, srcCanvas, targetImageLayer.id, imageKey);
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        console.error('Face Recovery init failed:', err);
        setFaceRestore((cur) => ({ ...cur, enabled: false }));
        setFaceRestoreStatus(null);
        setFaceRestoreBusy(false);
        showToast(err instanceof Error ? err.message : 'Face Recovery failed.');
      }
    },
    [faceRestore, runFaceRestorePreview, showToast, targetImageLayer],
  );

  const handleUpdateFaceRestore = useCallback(
    (patch: Partial<FaceRestoreState>) => {
      setFaceRestore((cur) => {
        const next = { ...cur, ...patch };
        if (
          next.enabled &&
          faceRestoreSourceCanvasRef.current &&
          faceRestoreLayerIdRef.current &&
          faceRestoreImageKeyRef.current
        ) {
          const src = faceRestoreSourceCanvasRef.current;
          const lid = faceRestoreLayerIdRef.current;
          const key = faceRestoreImageKeyRef.current;
          if (faceRestoreTimerRef.current) window.clearTimeout(faceRestoreTimerRef.current);
          faceRestoreTimerRef.current = window.setTimeout(() => {
            void runFaceRestorePreview(next, src, lid, key);
          }, 120);
        }
        return next;
      });
    },
    [runFaceRestorePreview],
  );

  const handleResetFaceRestore = useCallback(() => {
    const resetCfg: FaceRestoreState = {
      ...DEFAULT_FACE_RESTORE,
      enabled: faceRestore.enabled,
      detectedFaces: faceRestore.detectedFaces,
    };
    setFaceRestore(resetCfg);
    if (
      resetCfg.enabled &&
      faceRestoreSourceCanvasRef.current &&
      faceRestoreLayerIdRef.current &&
      faceRestoreImageKeyRef.current
    ) {
      void runFaceRestorePreview(
        resetCfg,
        faceRestoreSourceCanvasRef.current,
        faceRestoreLayerIdRef.current,
        faceRestoreImageKeyRef.current,
      );
    }
  }, [faceRestore.detectedFaces, faceRestore.enabled, runFaceRestorePreview]);

  const handleApplyFaceRestore = useCallback(async () => {
    const srcCanvas = faceRestoreSourceCanvasRef.current;
    const layerId = faceRestoreLayerIdRef.current;
    const imageKey = faceRestoreImageKeyRef.current;
    if (!srcCanvas || !layerId || !imageKey) return;
    setFaceRestoreBusy(true);
    setFaceRestoreStatus('Applying face recovery...');
    try {
      const client = await loadFaceRestoreClient();
      const res = await client.runFaceRecovery(srcCanvas, imageKey, {
        strength: faceRestore.strength,
        eyeCrispness: faceRestore.eyeCrispness,
        maxDimension: 2560,
      });
      if (res.detectedFaces === 0) {
        setFaceRestoreStatus('No faces detected in this photo');
        setFaceRestoreBusy(false);
        return;
      }
      const dataUrl = res.canvas.toDataURL('image/png');
      handleUpdateLayer(layerId, { src: dataUrl }, true);
      faceRestoreSourceCanvasRef.current = null;
      faceRestoreLayerIdRef.current = null;
      faceRestoreImageKeyRef.current = null;
      setFaceRestorePreview(null);
      setFaceRestoreStatus(null);
      setFaceRestore((cur) => ({ ...cur, enabled: false, detectedFaces: 0 }));
      showToast('Face Recovery applied.');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Face Recovery apply failed.');
    } finally {
      setFaceRestoreBusy(false);
    }
  }, [faceRestore.eyeCrispness, faceRestore.strength, handleUpdateLayer, loadFaceRestoreClient, showToast]);

  const runAiDenoisePreview = useCallback(
    async (cfg: AiDenoiseState, srcCanvas: HTMLCanvasElement, layerId: string) => {
      denoiseAbortRef.current?.abort();
      const controller = new AbortController();
      denoiseAbortRef.current = controller;
      setAiDenoiseBusy(true);
      setAiDenoiseStatus('Denoising...');
      try {
        const client = await loadDenoiseClient();
        if (controller.signal.aborted) return;
        const res = await client.runAiDenoise(srcCanvas, {
          strength: cfg.strength,
          preserveDetail: cfg.preserveDetail,
          colorNoise: cfg.colorNoise,
          maxDimension: 1280,
          signal: controller.signal,
          onProgress: (_pct, msg) => {
            if (!controller.signal.aborted) setAiDenoiseStatus(msg);
          },
        });
        if (controller.signal.aborted) return;
        setAiDenoisePreview({ layerId, canvas: res.canvas, tick: Date.now() });
        setAiDenoiseStatus(res.usedFallback ? client.DENOISE_FALLBACK_NOTE : null);
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        console.error('AI Denoise failed:', err);
        setAiDenoiseStatus(err instanceof Error ? err.message : 'AI Denoise failed.');
      } finally {
        if (!controller.signal.aborted) {
          setAiDenoiseBusy(false);
        }
      }
    },
    [loadDenoiseClient],
  );

  const handleToggleAiDenoise = useCallback(
    async (enabled: boolean) => {
      if (!enabled) {
        if (denoiseTimerRef.current) {
          window.clearTimeout(denoiseTimerRef.current);
          denoiseTimerRef.current = null;
        }
        denoiseAbortRef.current?.abort();
        denoiseAbortRef.current = null;
        denoiseSession.mod?.cancelPendingDenoiseRequests();
        setAiDenoise((cur) => ({ ...cur, enabled: false }));
        setAiDenoisePreview(null);
        setAiDenoiseStatus(null);
        setAiDenoiseBusy(false);
        return;
      }
      if (!targetImageLayer) return;

      // Turn off competing live previews cleanly
      setLensBlur((cur) => (cur.enabled ? { ...cur, enabled: false } : cur));
      setLensBlurPreview(null);
      setDepthRelight((cur) => (cur.enabled ? { ...cur, enabled: false } : cur));
      setDepthRelightPreview(null);
      setFaceRestore((cur) => (cur.enabled ? { ...cur, enabled: false } : cur));
      setFaceRestorePreview(null);
      setColorize((cur) => (cur.enabled ? { ...cur, enabled: false } : cur));
      setColorizePreview(null);
      setScratchRepair((cur) => (cur.enabled ? { ...cur, enabled: false, showMask: false } : cur));
      setScratchRepairPreview(null);

      const nextCfg: AiDenoiseState = { ...aiDenoise, enabled: true };
      setAiDenoise(nextCfg);
      setAiDenoiseBusy(true);
      setAiDenoiseStatus('Preparing AI Denoise...');

      try {
        const img = await loadHtmlImage(targetImageLayer.src);
        const srcCanvas = document.createElement('canvas');
        srcCanvas.width = img.naturalWidth || img.width || targetImageLayer.naturalWidth || 1;
        srcCanvas.height = img.naturalHeight || img.height || targetImageLayer.naturalHeight || 1;
        const sctx = srcCanvas.getContext('2d');
        if (!sctx) throw new Error('Canvas 2D context unavailable for AI Denoise.');
        sctx.drawImage(img, 0, 0, srcCanvas.width, srcCanvas.height);
        denoiseSourceCanvasRef.current = srcCanvas;
        denoiseLayerIdRef.current = targetImageLayer.id;
        await runAiDenoisePreview(nextCfg, srcCanvas, targetImageLayer.id);
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        console.error('AI Denoise init failed:', err);
        setAiDenoise((cur) => ({ ...cur, enabled: false }));
        setAiDenoiseStatus(null);
        setAiDenoiseBusy(false);
        showToast(err instanceof Error ? err.message : 'AI Denoise failed.');
      }
    },
    [aiDenoise, denoiseSession, runAiDenoisePreview, showToast, targetImageLayer],
  );

  const handleCancelAiDenoise = useCallback(() => {
    if (denoiseTimerRef.current) {
      window.clearTimeout(denoiseTimerRef.current);
      denoiseTimerRef.current = null;
    }
    denoiseAbortRef.current?.abort();
    denoiseAbortRef.current = null;
    denoiseSession.mod?.cancelPendingDenoiseRequests();
    setAiDenoiseBusy(false);
    setAiDenoiseStatus('Denoise cancelled');
  }, [denoiseSession]);

  const handleUpdateAiDenoise = useCallback(
    (patch: Partial<AiDenoiseState>) => {
      setAiDenoise((cur) => {
        const next = { ...cur, ...patch };
        if (next.enabled && denoiseSourceCanvasRef.current && denoiseLayerIdRef.current) {
          const src = denoiseSourceCanvasRef.current;
          const lid = denoiseLayerIdRef.current;
          if (denoiseTimerRef.current) window.clearTimeout(denoiseTimerRef.current);
          denoiseTimerRef.current = window.setTimeout(() => {
            void runAiDenoisePreview(next, src, lid);
          }, 150);
        }
        return next;
      });
    },
    [runAiDenoisePreview],
  );

  const handleResetAiDenoise = useCallback(() => {
    const resetCfg: AiDenoiseState = { ...DEFAULT_AI_DENOISE, enabled: aiDenoise.enabled };
    setAiDenoise(resetCfg);
    if (resetCfg.enabled && denoiseSourceCanvasRef.current && denoiseLayerIdRef.current) {
      void runAiDenoisePreview(resetCfg, denoiseSourceCanvasRef.current, denoiseLayerIdRef.current);
    }
  }, [aiDenoise.enabled, runAiDenoisePreview]);

  const handleApplyAiDenoise = useCallback(async () => {
    const srcCanvas = denoiseSourceCanvasRef.current;
    const layerId = denoiseLayerIdRef.current;
    if (!srcCanvas || !layerId) return;
    denoiseAbortRef.current?.abort();
    const controller = new AbortController();
    denoiseAbortRef.current = controller;
    setAiDenoiseBusy(true);
    setAiDenoiseStatus('Applying AI Denoise...');
    try {
      const client = await loadDenoiseClient();
      const res = await client.runAiDenoise(srcCanvas, {
        strength: aiDenoise.strength,
        preserveDetail: aiDenoise.preserveDetail,
        colorNoise: aiDenoise.colorNoise,
        maxDimension: 2560,
        signal: controller.signal,
        onProgress: (_pct, msg) => {
          if (!controller.signal.aborted) setAiDenoiseStatus(msg);
        },
      });
      if (controller.signal.aborted) return;
      const dataUrl = res.canvas.toDataURL('image/png');
      handleUpdateLayer(layerId, { src: dataUrl }, true);
      denoiseSourceCanvasRef.current = null;
      denoiseLayerIdRef.current = null;
      setAiDenoisePreview(null);
      setAiDenoiseStatus(null);
      setAiDenoise((cur) => ({ ...cur, enabled: false }));
      showToast('AI Denoise applied.');
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      showToast(err instanceof Error ? err.message : 'AI Denoise apply failed.');
    } finally {
      if (!controller.signal.aborted) {
        setAiDenoiseBusy(false);
      }
    }
  }, [aiDenoise.colorNoise, aiDenoise.preserveDetail, aiDenoise.strength, handleUpdateLayer, loadDenoiseClient, showToast]);

  const handleCancelUpscale = useCallback(() => {
    upscaleAbortRef.current?.abort();
    upscaleAbortRef.current = null;
    upscaleSessionState.mod?.cancelPendingUpscaleRequests();
    setUpscaleBusy(false);
    setUpscaleStatus(null);
  }, [upscaleSessionState]);

  const handleRunUpscale = useCallback(
    async (scaleOverride?: 2 | 4) => {
      if (!targetImageLayer || upscaleBusy) return;
      const factor = scaleOverride ?? upscaleScale;

      upscaleAbortRef.current?.abort();
      const controller = new AbortController();
      upscaleAbortRef.current = controller;

      setUpscaleBusy(true);
      setUpscaleStatus(
        upscaleSessionState.loaded
          ? 'Upscaling image...'
          : 'Preparing AI Upscale (one-time)...',
      );

      try {
        const [upscaleClient, img] = await Promise.all([
          loadUpscaleClient(),
          loadHtmlImage(targetImageLayer.src),
        ]);
        if (controller.signal.aborted) return;

        const srcCanvas = document.createElement('canvas');
        srcCanvas.width = img.naturalWidth || img.width || targetImageLayer.naturalWidth || 1;
        srcCanvas.height = img.naturalHeight || img.height || targetImageLayer.naturalHeight || 1;
        const sctx = srcCanvas.getContext('2d');
        if (!sctx) throw new Error('Canvas 2D context unavailable for AI Upscale.');
        sctx.drawImage(img, 0, 0, srcCanvas.width, srcCanvas.height);

        let outCanvas: HTMLCanvasElement;
        let usedFallback = false;
        let backendLabel = '';

        try {
          const res = await upscaleClient.upscaleCanvasWithSpan(
            srcCanvas,
            factor,
            (p) => {
              if (controller.signal.aborted) return;
              setUpscaleStatus(p.message);
              if (p.backend) {
                setActiveAiBackend(`SPAN ${factor}x · ${p.backend.toUpperCase()}`);
              }
            },
            { signal: controller.signal },
          );
          if (controller.signal.aborted) return;
          outCanvas = res.canvas;
          backendLabel = `SPAN ${factor}× (${res.backend.toUpperCase()})`;
          setActiveAiBackend(`SPAN ${factor}x · ${res.backend.toUpperCase()}`);
        } catch (err) {
          if (err instanceof Error && err.name === 'AbortError') return;
          console.warn('SPAN ONNX model unreachable, using HD sharpen fallback:', err);
          usedFallback = true;
          setUpscaleStatus('AI Upscale model unavailable — used HD sharpen');
          outCanvas = upscaleClient.upscaleCanvasFallback(srcCanvas, factor);
        }

        const dataUrl = outCanvas.toDataURL('image/png');
        handleUpdateLayer(
          targetImageLayer.id,
          {
            src: dataUrl,
            naturalWidth: outCanvas.width,
            naturalHeight: outCanvas.height,
          },
          true,
        );
        if (usedFallback) {
          showToast(
            `AI Upscale model unavailable — used HD sharpen (${outCanvas.width}×${outCanvas.height}).`,
          );
        } else {
          setUpscaleStatus(null);
          showToast(`Upscaled ${backendLabel} to ${outCanvas.width}×${outCanvas.height}.`);
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        console.error('Upscale failed:', err);
        setUpscaleStatus(null);
        showToast(err instanceof Error ? err.message : 'AI Upscale failed.');
      } finally {
        if (!controller.signal.aborted) {
          setUpscaleBusy(false);
        }
      }
    },
    [
      handleUpdateLayer,
      loadUpscaleClient,
      showToast,
      targetImageLayer,
      upscaleBusy,
      upscaleScale,
      upscaleSessionState.loaded,
    ],
  );

  // ---------------- DDColor-tiny B&W -> Color ----------------
  const runColorizePreview = useCallback(
    async (
      cfg: ColorizeState,
      srcCanvas: HTMLCanvasElement,
      layerId: string,
      imageKey: string,
    ) => {
      colorizeAbortRef.current?.abort();
      const controller = new AbortController();
      colorizeAbortRef.current = controller;
      setColorizeBusy(true);
      setColorizeStatus('Preparing DDColor…');
      try {
        const client = await loadColorizeClient();
        if (controller.signal.aborted) return;
        const res = await client.runPhotoColorize(srcCanvas, {
          intensity: cfg.intensity,
          vibrance: cfg.vibrance,
          maxDimension: 1280,
          cacheKey: imageKey,
          releaseAfterRun: false,
          signal: controller.signal,
          onProgress: (_pct, msg, backend) => {
            if (controller.signal.aborted) return;
            setColorizeStatus(msg);
            if (backend) setActiveAiBackend(`DDColor · ${backend.toUpperCase()}`);
          },
        });
        if (controller.signal.aborted) return;
        if (res.status === 'unavailable') {
          setColorizePreview(null);
          setColorizeStatus(res.message);
          return;
        }
        setActiveAiBackend(`DDColor · ${res.backend.toUpperCase()}`);
        setColorizePreview({ layerId, canvas: res.canvas, tick: Date.now() });
        setColorizeStatus(null);
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        console.error('Colorize failed:', err);
        setColorizePreview(null);
        setColorizeStatus(err instanceof Error ? err.message : 'Colorize failed.');
      } finally {
        if (!controller.signal.aborted) {
          setColorizeBusy(false);
        }
      }
    },
    [loadColorizeClient],
  );

  const handleToggleColorize = useCallback(
    async (enabled: boolean) => {
      if (!enabled) {
        if (colorizeTimerRef.current) {
          window.clearTimeout(colorizeTimerRef.current);
          colorizeTimerRef.current = null;
        }
        colorizeAbortRef.current?.abort();
        colorizeAbortRef.current = null;
        colorizeSession.mod?.cancelPendingColorizeRequests();
        setColorize((cur) => ({ ...cur, enabled: false }));
        setColorizePreview(null);
        setColorizeStatus(null);
        setColorizeBusy(false);
        return;
      }
      if (!targetImageLayer) return;

      // Turn off competing live previews cleanly
      setLensBlur((cur) => (cur.enabled ? { ...cur, enabled: false } : cur));
      setLensBlurPreview(null);
      setDepthRelight((cur) => (cur.enabled ? { ...cur, enabled: false } : cur));
      setDepthRelightPreview(null);
      setFaceRestore((cur) => (cur.enabled ? { ...cur, enabled: false } : cur));
      setFaceRestorePreview(null);
      setAiDenoise((cur) => (cur.enabled ? { ...cur, enabled: false } : cur));
      setAiDenoisePreview(null);
      setScratchRepair((cur) => (cur.enabled ? { ...cur, enabled: false, showMask: false } : cur));
      setScratchRepairPreview(null);

      const nextCfg: ColorizeState = { ...colorize, enabled: true };
      setColorize(nextCfg);
      setColorizeBusy(true);
      setColorizeStatus('Preparing DDColor…');

      try {
        const srcSig = `${targetImageLayer.src.length}:${targetImageLayer.src.slice(0, 48)}:${targetImageLayer.src.slice(-48)}`;
        const imageKey = `${targetImageLayer.id}:${srcSig}`;
        let srcCanvas = colorizeSourceCanvasRef.current;
        if (!srcCanvas || colorizeImageKeyRef.current !== imageKey) {
          if (srcCanvas) {
            srcCanvas.width = 0;
            srcCanvas.height = 0;
          }
          const img = await loadHtmlImage(targetImageLayer.src);
          srcCanvas = document.createElement('canvas');
          srcCanvas.width = img.naturalWidth || img.width || targetImageLayer.naturalWidth || 1;
          srcCanvas.height = img.naturalHeight || img.height || targetImageLayer.naturalHeight || 1;
          const sctx = srcCanvas.getContext('2d');
          if (!sctx) throw new Error('Canvas 2D context unavailable for Colorize.');
          sctx.drawImage(img, 0, 0, srcCanvas.width, srcCanvas.height);
          colorizeSourceCanvasRef.current = srcCanvas;
          colorizeLayerIdRef.current = targetImageLayer.id;
          colorizeImageKeyRef.current = imageKey;
        }
        await runColorizePreview(nextCfg, srcCanvas, targetImageLayer.id, imageKey);
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        console.error('Colorize init failed:', err);
        setColorize((cur) => ({ ...cur, enabled: false }));
        setColorizeStatus(null);
        setColorizeBusy(false);
        showToast(err instanceof Error ? err.message : 'Colorize failed.');
      }
    },
    [colorize, colorizeSession, runColorizePreview, showToast, targetImageLayer],
  );

  const handleCancelColorize = useCallback(() => {
    if (colorizeTimerRef.current) {
      window.clearTimeout(colorizeTimerRef.current);
      colorizeTimerRef.current = null;
    }
    colorizeAbortRef.current?.abort();
    colorizeAbortRef.current = null;
    colorizeSession.mod?.cancelPendingColorizeRequests();
    setColorizeBusy(false);
    setColorizeStatus('Colorize cancelled');
  }, [colorizeSession]);

  const handleUpdateColorize = useCallback(
    (patch: Partial<ColorizeState>) => {
      setColorize((cur) => {
        const next = { ...cur, ...patch };
        if (
          next.enabled &&
          colorizeSourceCanvasRef.current &&
          colorizeLayerIdRef.current &&
          colorizeImageKeyRef.current
        ) {
          const src = colorizeSourceCanvasRef.current;
          const lid = colorizeLayerIdRef.current;
          const key = colorizeImageKeyRef.current;
          if (colorizeTimerRef.current) window.clearTimeout(colorizeTimerRef.current);
          colorizeTimerRef.current = window.setTimeout(() => {
            void runColorizePreview(next, src, lid, key);
          }, 90);
        }
        return next;
      });
    },
    [runColorizePreview],
  );

  const handleResetColorize = useCallback(() => {
    const resetCfg: ColorizeState = { ...DEFAULT_COLORIZE, enabled: colorize.enabled };
    setColorize(resetCfg);
    if (
      resetCfg.enabled &&
      colorizeSourceCanvasRef.current &&
      colorizeLayerIdRef.current &&
      colorizeImageKeyRef.current
    ) {
      void runColorizePreview(
        resetCfg,
        colorizeSourceCanvasRef.current,
        colorizeLayerIdRef.current,
        colorizeImageKeyRef.current,
      );
    }
  }, [colorize.enabled, runColorizePreview]);

  const handleApplyColorize = useCallback(async () => {
    const srcCanvas = colorizeSourceCanvasRef.current;
    const layerId = colorizeLayerIdRef.current;
    const imageKey = colorizeImageKeyRef.current;
    if (!srcCanvas || !layerId || !imageKey) return;
    colorizeAbortRef.current?.abort();
    const controller = new AbortController();
    colorizeAbortRef.current = controller;
    setColorizeBusy(true);
    setColorizeStatus('Applying full-res Colorize...');
    try {
      const client = await loadColorizeClient();
      const res = await client.runPhotoColorize(srcCanvas, {
        intensity: colorize.intensity,
        vibrance: colorize.vibrance,
        maxDimension: 2560,
        cacheKey: imageKey,
        releaseAfterRun: false,
        signal: controller.signal,
        onProgress: (_pct, msg) => {
          if (!controller.signal.aborted) setColorizeStatus(msg);
        },
      });
      if (controller.signal.aborted) return;
      if (res.status === 'unavailable') {
        setColorizeStatus(res.message);
        return;
      }
      const dataUrl = res.canvas.toDataURL('image/png');
      res.canvas.width = 0;
      res.canvas.height = 0;
      handleUpdateLayer(layerId, { src: dataUrl }, true);
      srcCanvas.width = 0;
      srcCanvas.height = 0;
      colorizeSourceCanvasRef.current = null;
      colorizeLayerIdRef.current = null;
      colorizeImageKeyRef.current = null;
      client.clearColorizeChromaCache();
      setColorizePreview(null);
      setColorizeStatus(null);
      setColorize((cur) => ({ ...cur, enabled: false }));
      showToast('Colorize applied.');
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      showToast(err instanceof Error ? err.message : 'Colorize apply failed.');
    } finally {
      if (!controller.signal.aborted) {
        setColorizeBusy(false);
      }
    }
  }, [colorize.intensity, colorize.vibrance, handleUpdateLayer, loadColorizeClient, showToast]);

  // ---------------- Automatic Scratch/Crack Detection & MI-GAN Repair ----------------
  const runScratchRepairPreview = useCallback(
    async (cfg: ScratchRepairState, srcCanvas: HTMLCanvasElement, layerId: string) => {
      scratchRepairAbortRef.current?.abort();
      const controller = new AbortController();
      scratchRepairAbortRef.current = controller;
      setScratchRepairBusy(true);
      setScratchRepairStatus('Detecting scratches…');
      try {
        const client = await loadScratchRepairClient();
        if (controller.signal.aborted) return;
        const derivedDilation = cfg.sensitivity >= 60 ? 2 : 1;
        const res = await client.runAutoScratchRepair(srcCanvas, {
          sensitivity: cfg.sensitivity,
          dilationPx: derivedDilation,
          maxDimension: 1280,
          releaseAfterRun: false,
          returnMask: true,
          signal: controller.signal,
          onProgress: (_stage, _pct, msg, backend) => {
            if (controller.signal.aborted) return;
            setScratchRepairStatus(msg);
            if (backend) setActiveAiBackend(`MI-GAN · ${backend.toUpperCase()}`);
          },
        });
        if (controller.signal.aborted) return;
        if (res.status === 'unavailable') {
          setScratchRepairPreview(null);
          setScratchRepairStatus(res.message);
          return;
        }
        setActiveAiBackend(`MI-GAN · ${res.backend.toUpperCase()}`);
        if (scratchRepairRepairedCanvasRef.current) {
          scratchRepairRepairedCanvasRef.current.width = 0;
          scratchRepairRepairedCanvasRef.current.height = 0;
        }
        scratchRepairRepairedCanvasRef.current = res.canvas;
        scratchRepairMaskRef.current = res.maskBytes
          ? { bytes: res.maskBytes, width: res.width, height: res.height }
          : null;
        setScratchRepair((cur) => ({
          ...cur,
          coveragePct: res.coveragePct,
          dirtyTiles: res.dirtyTiles,
        }));
        if (res.maskedPixels === 0) {
          setScratchRepairPreview(null);
          setScratchRepairStatus('No scratches or cracks detected.');
        } else {
          const previewCanvas =
            cfg.showMask && res.maskBytes
              ? client.buildScratchMaskOverlayCanvas(srcCanvas, res.maskBytes, res.width, res.height)
              : res.canvas;
          setScratchRepairPreview({ layerId, canvas: previewCanvas, tick: Date.now() });
          setScratchRepairStatus(
            `Repaired ${res.dirtyTiles}/${res.totalTiles} tiles (${res.coveragePct}% area)`,
          );
        }
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        console.error('Scratch Repair failed:', err);
        setScratchRepairPreview(null);
        setScratchRepairStatus(err instanceof Error ? err.message : 'Scratch Repair failed.');
      } finally {
        if (!controller.signal.aborted) {
          setScratchRepairBusy(false);
        }
      }
    },
    [loadScratchRepairClient],
  );

  const handleToggleScratchRepair = useCallback(
    async (enabled: boolean) => {
      if (!enabled) {
        if (scratchRepairTimerRef.current) {
          window.clearTimeout(scratchRepairTimerRef.current);
          scratchRepairTimerRef.current = null;
        }
        scratchRepairAbortRef.current?.abort();
        scratchRepairAbortRef.current = null;
        scratchRepairSession.mod?.cancelPendingScratchRepairRequests();
        setScratchRepair((cur) => ({ ...cur, enabled: false, showMask: false }));
        setScratchRepairPreview(null);
        setScratchRepairStatus(null);
        setScratchRepairBusy(false);
        return;
      }
      if (!targetImageLayer) return;

      // Turn off competing live previews cleanly
      setLensBlur((cur) => (cur.enabled ? { ...cur, enabled: false } : cur));
      setLensBlurPreview(null);
      setDepthRelight((cur) => (cur.enabled ? { ...cur, enabled: false } : cur));
      setDepthRelightPreview(null);
      setFaceRestore((cur) => (cur.enabled ? { ...cur, enabled: false } : cur));
      setFaceRestorePreview(null);
      setAiDenoise((cur) => (cur.enabled ? { ...cur, enabled: false } : cur));
      setAiDenoisePreview(null);
      setColorize((cur) => (cur.enabled ? { ...cur, enabled: false } : cur));
      setColorizePreview(null);

      const nextCfg: ScratchRepairState = { ...scratchRepair, enabled: true };
      setScratchRepair(nextCfg);
      setScratchRepairBusy(true);
      setScratchRepairStatus('Detecting scratches…');

      try {
        if (scratchRepairSourceCanvasRef.current) {
          scratchRepairSourceCanvasRef.current.width = 0;
          scratchRepairSourceCanvasRef.current.height = 0;
        }
        const img = await loadHtmlImage(targetImageLayer.src);
        const srcCanvas = document.createElement('canvas');
        srcCanvas.width = img.naturalWidth || img.width || targetImageLayer.naturalWidth || 1;
        srcCanvas.height = img.naturalHeight || img.height || targetImageLayer.naturalHeight || 1;
        const sctx = srcCanvas.getContext('2d');
        if (!sctx) throw new Error('Canvas 2D context unavailable for Scratch Repair.');
        sctx.drawImage(img, 0, 0, srcCanvas.width, srcCanvas.height);
        scratchRepairSourceCanvasRef.current = srcCanvas;
        scratchRepairLayerIdRef.current = targetImageLayer.id;
        await runScratchRepairPreview(nextCfg, srcCanvas, targetImageLayer.id);
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
        console.error('Scratch Repair init failed:', err);
        setScratchRepair((cur) => ({ ...cur, enabled: false }));
        setScratchRepairStatus(null);
        setScratchRepairBusy(false);
        showToast(err instanceof Error ? err.message : 'Scratch Repair failed.');
      }
    },
    [runScratchRepairPreview, scratchRepair, scratchRepairSession, showToast, targetImageLayer],
  );

  const handleCancelScratchRepair = useCallback(() => {
    if (scratchRepairTimerRef.current) {
      window.clearTimeout(scratchRepairTimerRef.current);
      scratchRepairTimerRef.current = null;
    }
    scratchRepairAbortRef.current?.abort();
    scratchRepairAbortRef.current = null;
    scratchRepairSession.mod?.cancelPendingScratchRepairRequests();
    setScratchRepairBusy(false);
    setScratchRepairStatus('Scratch repair cancelled');
  }, [scratchRepairSession]);

  const handleUpdateScratchRepair = useCallback(
    (patch: Partial<ScratchRepairState>) => {
      setScratchRepair((cur) => {
        const next = { ...cur, ...patch };
        const lid = scratchRepairLayerIdRef.current;
        const src = scratchRepairSourceCanvasRef.current;

        // Instant mask overlay toggle without re-running ONNX
        if (
          patch.showMask !== undefined &&
          patch.sensitivity === undefined &&
          patch.dilationPx === undefined
        ) {
          if (lid && src && scratchRepairRepairedCanvasRef.current) {
            if (next.showMask && scratchRepairMaskRef.current && scratchRepairSession.mod) {
              const overlay = scratchRepairSession.mod.buildScratchMaskOverlayCanvas(
                src,
                scratchRepairMaskRef.current.bytes,
                scratchRepairMaskRef.current.width,
                scratchRepairMaskRef.current.height,
              );
              setScratchRepairPreview({ layerId: lid, canvas: overlay, tick: Date.now() });
            } else {
              setScratchRepairPreview({
                layerId: lid,
                canvas: scratchRepairRepairedCanvasRef.current,
                tick: Date.now(),
              });
            }
          }
          return next;
        }

        if (next.enabled && src && lid) {
          if (scratchRepairTimerRef.current) window.clearTimeout(scratchRepairTimerRef.current);
          scratchRepairTimerRef.current = window.setTimeout(() => {
            void runScratchRepairPreview(next, src, lid);
          }, 180);
        }
        return next;
      });
    },
    [runScratchRepairPreview, scratchRepairSession],
  );

  const handleResetScratchRepair = useCallback(() => {
    const resetCfg: ScratchRepairState = {
      ...DEFAULT_SCRATCH_REPAIR,
      enabled: scratchRepair.enabled,
    };
    setScratchRepair(resetCfg);
    if (
      resetCfg.enabled &&
      scratchRepairSourceCanvasRef.current &&
      scratchRepairLayerIdRef.current
    ) {
      void runScratchRepairPreview(
        resetCfg,
        scratchRepairSourceCanvasRef.current,
        scratchRepairLayerIdRef.current,
      );
    }
  }, [runScratchRepairPreview, scratchRepair.enabled]);

  const handleApplyScratchRepair = useCallback(async () => {
    const srcCanvas = scratchRepairSourceCanvasRef.current;
    const layerId = scratchRepairLayerIdRef.current;
    if (!srcCanvas || !layerId) return;
    scratchRepairAbortRef.current?.abort();
    const controller = new AbortController();
    scratchRepairAbortRef.current = controller;
    setScratchRepairBusy(true);
    setScratchRepairStatus('Applying full-res Scratch Repair…');
    try {
      const client = await loadScratchRepairClient();
      const derivedDilation = scratchRepair.sensitivity >= 60 ? 2 : 1;
      const res = await client.runAutoScratchRepair(srcCanvas, {
        sensitivity: scratchRepair.sensitivity,
        dilationPx: derivedDilation,
        maxDimension: 2560,
        releaseAfterRun: false,
        returnMask: false,
        signal: controller.signal,
        onProgress: (_stage, _pct, msg) => {
          if (!controller.signal.aborted) setScratchRepairStatus(msg);
        },
      });
      if (controller.signal.aborted) return;
      if (res.status === 'unavailable') {
        setScratchRepairStatus(res.message);
        return;
      }
      if (res.maskedPixels === 0) {
        res.canvas.width = 0;
        res.canvas.height = 0;
        setScratchRepairStatus('No scratches or cracks detected.');
        return;
      }
      const dataUrl = res.canvas.toDataURL('image/png');
      res.canvas.width = 0;
      res.canvas.height = 0;
      handleUpdateLayer(layerId, { src: dataUrl }, true);
      srcCanvas.width = 0;
      srcCanvas.height = 0;
      scratchRepairSourceCanvasRef.current = null;
      if (scratchRepairRepairedCanvasRef.current) {
        scratchRepairRepairedCanvasRef.current.width = 0;
        scratchRepairRepairedCanvasRef.current.height = 0;
        scratchRepairRepairedCanvasRef.current = null;
      }
      scratchRepairMaskRef.current = null;
      scratchRepairLayerIdRef.current = null;
      setScratchRepairPreview(null);
      setScratchRepairStatus(null);
      setScratchRepair((cur) => ({ ...cur, enabled: false, showMask: false, coveragePct: 0, dirtyTiles: 0 }));
      showToast('Scratch Repair applied.');
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      showToast(err instanceof Error ? err.message : 'Scratch Repair apply failed.');
    } finally {
      if (!controller.signal.aborted) {
        setScratchRepairBusy(false);
      }
    }
  }, [
    handleUpdateLayer,
    loadScratchRepairClient,
    scratchRepair.sensitivity,
    showToast,
  ]);

  // ---------------- 1-Click Sequential Auto-Restore Pipeline ----------------
  const handleUpdateAutoRestore = useCallback((patch: Partial<AutoRestoreState>) => {
    setAutoRestore((cur) => ({ ...cur, ...patch }));
  }, []);

  const handleCancelAutoRestore = useCallback(() => {
    autoRestoreAbortRef.current?.abort();
    autoRestoreAbortRef.current = null;
    setAutoRestoreBusy(false);
    setAutoRestoreStatus('Auto-Restore cancelled');
  }, []);

  const handleRunAutoRestore = useCallback(async () => {
    if (!targetImageLayer || autoRestoreBusy) return;
    autoRestoreAbortRef.current?.abort();
    const controller = new AbortController();
    autoRestoreAbortRef.current = controller;

    // Clear competing previews before running sequential pipeline
    setLensBlur((cur) => (cur.enabled ? { ...cur, enabled: false } : cur));
    setLensBlurPreview(null);
    setDepthRelight((cur) => (cur.enabled ? { ...cur, enabled: false } : cur));
    setDepthRelightPreview(null);
    setFaceRestore((cur) => (cur.enabled ? { ...cur, enabled: false } : cur));
    setFaceRestorePreview(null);
    setAiDenoise((cur) => (cur.enabled ? { ...cur, enabled: false } : cur));
    setAiDenoisePreview(null);
    setColorize((cur) => (cur.enabled ? { ...cur, enabled: false } : cur));
    setColorizePreview(null);
    setScratchRepair((cur) => (cur.enabled ? { ...cur, enabled: false, showMask: false } : cur));
    setScratchRepairPreview(null);

    setAutoRestoreBusy(true);
    setAutoRestoreStatus('Starting Auto-Restore…');

    let srcCanvas: HTMLCanvasElement | null = null;
    try {
      const [pipelineMod, img] = await Promise.all([
        import('../features/photo/photoRestorePipeline'),
        loadHtmlImage(targetImageLayer.src),
      ]);
      if (controller.signal.aborted) return;

      srcCanvas = document.createElement('canvas');
      srcCanvas.width = img.naturalWidth || img.width || targetImageLayer.naturalWidth || 1;
      srcCanvas.height = img.naturalHeight || img.height || targetImageLayer.naturalHeight || 1;
      const sctx = srcCanvas.getContext('2d');
      if (!sctx) throw new Error('Canvas 2D context unavailable for Auto-Restore.');
      sctx.drawImage(img, 0, 0, srcCanvas.width, srcCanvas.height);

      const srcSig = `${targetImageLayer.src.length}:${targetImageLayer.src.slice(0, 32)}`;
      const result = await pipelineMod.runPhotoRestorePipeline(srcCanvas, {
        enableScratchRepair: autoRestore.enableScratchRepair,
        enableFaceRestore: autoRestore.enableFaceRestore,
        enableUpscale2x: autoRestore.enableUpscale2x,
        enableColorize: autoRestore.enableColorize,
        scratchSensitivity: scratchRepair.sensitivity,
        faceStrength: faceRestore.strength,
        faceEyeCrispness: faceRestore.eyeCrispness,
        colorizeStrength: colorize.intensity,
        photoKey: `${targetImageLayer.id}:${srcSig}`,
        signal: controller.signal,
        onProgress: ({ message }) => {
          if (!controller.signal.aborted) setAutoRestoreStatus(message);
        },
      });
      if (controller.signal.aborted) return;

      if (result.modified && result.canvas) {
        const dataUrl = result.canvas.toDataURL('image/png');
        const outW = result.canvas.width;
        const outH = result.canvas.height;
        result.canvas.width = 0;
        result.canvas.height = 0;
        // Push the entire Auto-Restore run as a single Ctrl+Z undo entry
        handleUpdateLayer(
          targetImageLayer.id,
          { src: dataUrl, naturalWidth: outW, naturalHeight: outH },
          true,
        );
        setAutoRestoreStatus(result.statusMessage);
        showToast(result.statusMessage);
      } else {
        // Keep user's canvas completely untouched when all stages were skipped / unavailable (404)
        setAutoRestoreStatus(result.statusMessage);
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      console.error('Auto-Restore failed:', err);
      setAutoRestoreStatus(err instanceof Error ? err.message : 'Auto-Restore failed.');
    } finally {
      if (srcCanvas) {
        srcCanvas.width = 0;
        srcCanvas.height = 0;
      }
      if (!controller.signal.aborted) {
        setAutoRestoreBusy(false);
      }
    }
  }, [
    autoRestore,
    autoRestoreBusy,
    colorize.intensity,
    faceRestore.eyeCrispness,
    faceRestore.strength,
    handleUpdateLayer,
    scratchRepair.sensitivity,
    showToast,
    targetImageLayer,
  ]);

  const handleRemoveBackground = useCallback(async () => {
    if (!targetImageLayer) return;
    try {
      setBgRemovalStatus('Starting AI worker…');
      const result = await segmentBackgroundOnnx(targetImageLayer.src, {
        onProgress: (p) => {
          setBgRemovalStatus(`${p.message} (${Math.round(p.percent)}%)`);
          if (p.backend) {
            setActiveAiBackend(
              `${p.modelId?.includes('birefnet') ? 'BiRefNet' : 'MODNet'} · ${p.backend.toUpperCase()}`,
            );
          }
        },
      });
      const modelLabel = result.modelId.includes('birefnet') ? 'BiRefNet-lite 1024' : 'MODNet';
      setActiveAiBackend(`${modelLabel} · ${result.backend.toUpperCase()}`);
      handleUpdateLayer(
        targetImageLayer.id,
        {
          mask: {
            enabled: true,
            inverted: false,
            feather: 0.5,
            edgeShift: 0,
            smooth: 0,
            decontaminate: 35,
            fadeEdge: 0,
            kind: 'cutout',
            modelId: result.modelId,
            backend: result.backend,
            maskDataUrl: result.maskDataUrl,
            width: result.width,
            height: result.height,
          },
        },
        true,
      );
      setProjectState((prev) => ({
        ...prev,
        transparentBackground: true,
        selectedLayerId: targetImageLayer.id,
      }));
      setRightCollapsed(false);
      showToast(
        `Background removed via ${modelLabel} (${result.backend.toUpperCase()}) in ${(result.elapsedMs / 1000).toFixed(1)}s.`,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Background removal failed';
      showToast(`Background Remove error: ${msg}`);
    } finally {
      setBgRemovalStatus(null);
    }
  }, [targetImageLayer, handleUpdateLayer, setProjectState, showToast]);

  const handleUpdateLayerMask = useCallback(
    (layerId: string, patch: Partial<LayerMaskData>, recordHistory = false) => {
      const layer = state.layers.find((l) => l.id === layerId);
      if (!layer?.mask) return;
      handleUpdateLayer(
        layerId,
        { mask: { ...layer.mask, ...patch } },
        recordHistory,
      );
    },
    [state.layers, handleUpdateLayer],
  );

  const handleToggleLayerMask = useCallback(
    (layerId: string) => {
      const layer = state.layers.find((l) => l.id === layerId);
      if (!layer?.mask) return;
      handleUpdateLayer(
        layerId,
        { mask: { ...layer.mask, enabled: !layer.mask.enabled } },
        true,
      );
    },
    [state.layers, handleUpdateLayer],
  );

  const handleRemoveLayerMask = useCallback(
    (layerId: string) => {
      handleUpdateLayer(layerId, { mask: null }, true);
      if (activeTool === 'layer-mask-brush' || activeTool === 'layer-mask-eraser') {
        setActiveTool('select');
      }
      showToast('Removed layer mask — original photo restored.');
    },
    [handleUpdateLayer, activeTool, showToast],
  );

  const handleCommitLayerMask = useCallback(
    (layerId: string, maskDataUrl: string, w: number, h: number) => {
      const layer = state.layers.find((l) => l.id === layerId);
      const existing = layer?.mask;
      handleUpdateLayer(
        layerId,
        {
          mask: {
            enabled: true,
            inverted: existing?.inverted ?? false,
            feather: existing?.feather ?? 0.5,
            edgeShift: existing?.edgeShift ?? 0,
            smooth: existing?.smooth ?? 0,
            decontaminate: existing?.decontaminate ?? 35,
            fadeEdge: existing?.fadeEdge ?? 0,
            kind: existing?.kind ?? 'cutout',
            modelId: existing?.modelId,
            backend: existing?.backend,
            maskDataUrl,
            width: w,
            height: h,
          },
        },
        true,
      );
    },
    [state.layers, handleUpdateLayer],
  );

  const handleReplaceBackdrop = useCallback(
    (
      mode: 'transparent' | 'solid' | 'gradient' | 'stock',
      payload?: {
        color?: string;
        color1?: string;
        color2?: string;
        stockUrl?: string;
        stockTitle?: string;
      },
    ) => {
      if (mode === 'transparent') {
        commitDocChange((prev) => ({
          ...prev,
          transparentBackground: true,
          backgroundGradient: { ...(prev.backgroundGradient ?? DEFAULT_BACKGROUND_GRADIENT), enabled: false },
          layers: prev.layers.filter((l) => l.name !== 'Backdrop'),
        }));
        showToast('Backdrop set to transparent checkerboard.');
        return;
      }
      if (mode === 'solid') {
        commitDocChange((prev) => ({
          ...prev,
          transparentBackground: false,
          backgroundColor: payload?.color || prev.backgroundColor || '#ffffff',
          backgroundGradient: { ...(prev.backgroundGradient ?? DEFAULT_BACKGROUND_GRADIENT), enabled: false },
          layers: prev.layers.filter((l) => l.name !== 'Backdrop'),
        }));
        return;
      }
      if (mode === 'gradient') {
        commitDocChange((prev) => ({
          ...prev,
          transparentBackground: false,
          backgroundGradient: {
            enabled: true,
            color1: payload?.color1 || '#0f172a',
            color2: payload?.color2 || '#334155',
            angle: 135,
          },
          layers: prev.layers.filter((l) => l.name !== 'Backdrop'),
        }));
        return;
      }
      if (mode === 'stock' && payload?.stockUrl && targetImageLayer) {
        const backdropLayer: ImageLayer = {
          id: createLayerId('img'),
          name: 'Backdrop',
          kind: 'image',
          src: payload.stockUrl,
          visible: true,
          locked: false,
          opacity: 100,
          blendMode: 'normal',
          x: 0,
          y: 0,
          width: state.docWidth,
          height: state.docHeight,
          naturalWidth: state.docWidth,
          naturalHeight: state.docHeight,
          rotation: 0,
          flipX: false,
          flipY: false,
        };
        commitDocChange((prev) => {
          const withoutOld = prev.layers.filter((l) => l.name !== 'Backdrop');
          const targetIdx = withoutOld.findIndex((l) => l.id === targetImageLayer.id);
          const insertAt = targetIdx >= 0 ? targetIdx : 0;
          const nextLayers = [
            ...withoutOld.slice(0, insertAt),
            backdropLayer,
            ...withoutOld.slice(insertAt),
          ];
          return {
            ...prev,
            transparentBackground: false,
            layers: nextLayers,
          };
        });
        showToast(`Applied R2 backdrop: ${payload.stockTitle || 'Stock Photo'}.`);
      }
    },
    [commitDocChange, targetImageLayer, state.docWidth, state.docHeight, showToast],
  );

  // ============================================================
  // AI Sky Replace (SegFormer-B0 ADE20K + Foreground Match)
  // ============================================================

  const applySkySourceToExistingLayer = useCallback(
    async (skySrc: string, presetId: string, label: string) => {
      if (!skyLayer?.skyConfig) return;
      const lighting = await sampleSkyLighting(skySrc);
      const nextSkyCfg: SkyLayerConfig = {
        ...skyLayer.skyConfig,
        presetId,
        dominantRgb: lighting.dominantRgb,
        luminance: lighting.luminance,
      };
      commitDocChange((prev) => ({
        ...prev,
        layers: prev.layers.map((l) => {
          if (l.id === skyLayer.id && l.kind === 'image') {
            return { ...l, src: skySrc, skyConfig: nextSkyCfg };
          }
          if (l.id === nextSkyCfg.targetLayerId && l.kind === 'image') {
            return {
              ...l,
              skyForegroundMatch: {
                enabled: true,
                lighting: nextSkyCfg.foregroundLighting,
                color: nextSkyCfg.foregroundColor,
                dominantRgb: lighting.dominantRgb,
                luminance: lighting.luminance,
                horizonY: nextSkyCfg.horizonY,
              },
            };
          }
          return l;
        }),
      }));
      showToast(`Sky updated: ${label}.`);
    },
    [skyLayer, commitDocChange, showToast],
  );

  const handleReplaceSky = useCallback(
    async (requestedPreset?: SkyPreset) => {
      if (!targetImageLayer) return;
      const preset = requestedPreset ?? SKY_PRESETS[1]; // Default: Golden Sunset
      try {
        setSkyReplaceStatus('Segmenting sky…');
        const result = await segmentSkyOnnx(targetImageLayer.src, (p) => {
          setSkyReplaceStatus(`${p.message} (${Math.round(p.percent)}%)`);
          if (p.backend) {
            setActiveAiBackend(`SegFormer-B0 · ${p.backend.toUpperCase()}`);
          }
        });
        setActiveAiBackend(`SegFormer-B0 · ${result.backend.toUpperCase()}`);

        const nextSkyCfg: SkyLayerConfig = {
          presetId: preset.id,
          targetLayerId: targetImageLayer.id,
          shiftEdge: 0,
          fadeEdge: 18,
          brightness: 0,
          temperature: 0,
          skyScale: 105,
          flipHorizontal: false,
          horizonPosition: 0,
          foregroundLighting: 42,
          foregroundColor: 45,
          waterReflection: false,
          reflectionOpacity: 38,
          horizonY: result.horizonY,
          dominantRgb: [...preset.dominantRgb] as [number, number, number],
          luminance: preset.luminance,
        };

        const skyMask: LayerMaskData = {
          enabled: true,
          inverted: false,
          feather: 1.5,
          edgeShift: nextSkyCfg.shiftEdge,
          smooth: 2,
          decontaminate: 0,
          fadeEdge: nextSkyCfg.fadeEdge,
          kind: 'sky',
          modelId: result.modelId,
          backend: result.backend,
          maskDataUrl: result.maskDataUrl,
          width: result.width,
          height: result.height,
        };

        const newSkyLayer: ImageLayer = {
          id: skyLayer?.id ?? createLayerId('sky'),
          name: 'Sky',
          kind: 'image',
          src: preset.url,
          visible: true,
          locked: false,
          opacity: 100,
          blendMode: 'normal',
          x: targetImageLayer.x,
          y: targetImageLayer.y,
          width: targetImageLayer.width,
          height: targetImageLayer.height,
          naturalWidth: targetImageLayer.naturalWidth,
          naturalHeight: targetImageLayer.naturalHeight,
          rotation: targetImageLayer.rotation,
          flipX: false,
          flipY: false,
          mask: skyMask,
          skyConfig: nextSkyCfg,
        };

        commitDocChange((prev) => {
          const withoutOldSky = prev.layers.filter(
            (l) => !(l.kind === 'image' && Boolean((l as ImageLayer).skyConfig)),
          );
          const updatedBase = withoutOldSky.map((l) =>
            l.id === targetImageLayer.id && l.kind === 'image'
              ? {
                  ...l,
                  skyForegroundMatch: {
                    enabled: true,
                    lighting: nextSkyCfg.foregroundLighting,
                    color: nextSkyCfg.foregroundColor,
                    dominantRgb: nextSkyCfg.dominantRgb,
                    luminance: nextSkyCfg.luminance,
                    horizonY: nextSkyCfg.horizonY,
                  },
                }
              : l,
          );
          const targetIdx = updatedBase.findIndex((l) => l.id === targetImageLayer.id);
          const insertIdx = targetIdx >= 0 ? targetIdx + 1 : updatedBase.length;
          const nextLayers = [
            ...updatedBase.slice(0, insertIdx),
            newSkyLayer,
            ...updatedBase.slice(insertIdx),
          ];
          return {
            ...prev,
            layers: nextLayers,
            selectedLayerId: newSkyLayer.id,
          };
        });
        setRightCollapsed(false);
        showToast(
          `Sky replaced (${preset.name}) via SegFormer-B0 (${result.backend.toUpperCase()}) in ${(result.elapsedMs / 1000).toFixed(1)}s.`,
        );
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Sky segmentation failed';
        showToast(`Sky Replace error: ${msg}`);
      } finally {
        setSkyReplaceStatus(null);
      }
    },
    [targetImageLayer, skyLayer?.id, commitDocChange, showToast],
  );

  const handleSelectSkyPreset = useCallback(
    (preset: SkyPreset) => {
      void applySkySourceToExistingLayer(preset.url, preset.id, preset.name);
    },
    [applySkySourceToExistingLayer],
  );

  const handleUploadCustomSky = useCallback(
    (file: File) => {
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = String(reader.result || '');
        if (!dataUrl) return;
        if (skyLayer) {
          void applySkySourceToExistingLayer(dataUrl, 'custom', file.name);
        } else {
          void handleReplaceSky({
            id: 'custom',
            name: file.name,
            url: dataUrl,
            dominantRgb: [140, 170, 210],
            luminance: 0.6,
            swatchGradient: 'linear-gradient(180deg, #334155, #94a3b8)',
          });
        }
      };
      reader.readAsDataURL(file);
    },
    [skyLayer, applySkySourceToExistingLayer, handleReplaceSky],
  );

  const handlePickR2SkyPhoto = useCallback(
    (url: string, title: string) => {
      if (skyLayer) {
        void applySkySourceToExistingLayer(url, 'custom', title);
      } else {
        void handleReplaceSky({
          id: 'custom',
          name: title,
          url,
          dominantRgb: [140, 170, 210],
          luminance: 0.6,
          swatchGradient: 'linear-gradient(180deg, #334155, #94a3b8)',
        });
      }
    },
    [skyLayer, applySkySourceToExistingLayer, handleReplaceSky],
  );

  const handleUpdateSkyConfig = useCallback(
    (patch: Partial<SkyLayerConfig>, recordHistory = false) => {
      if (!skyLayer?.skyConfig) return;
      const nextCfg: SkyLayerConfig = { ...skyLayer.skyConfig, ...patch };
      const applyUpdate = (prev: PhotoProjectState): PhotoProjectState => ({
        ...prev,
        layers: prev.layers.map((l) => {
          if (l.id === skyLayer.id && l.kind === 'image') {
            return {
              ...l,
              skyConfig: nextCfg,
              mask: l.mask
                ? {
                    ...l.mask,
                    edgeShift: nextCfg.shiftEdge,
                    fadeEdge: nextCfg.fadeEdge,
                  }
                : l.mask,
            };
          }
          if (l.id === nextCfg.targetLayerId && l.kind === 'image') {
            return {
              ...l,
              skyForegroundMatch: {
                enabled: true,
                lighting: nextCfg.foregroundLighting,
                color: nextCfg.foregroundColor,
                dominantRgb: nextCfg.dominantRgb,
                luminance: nextCfg.luminance,
                horizonY: nextCfg.horizonY,
              },
            };
          }
          return l;
        }),
      });
      if (recordHistory) {
        commitDocChange(applyUpdate);
      } else {
        setProjectState(applyUpdate);
      }
    },
    [skyLayer, commitDocChange, setProjectState],
  );

  const handleRemoveSkyLayer = useCallback(() => {
    if (!skyLayer) return;
    const targetId = skyLayer.skyConfig?.targetLayerId;
    commitDocChange((prev) => ({
      ...prev,
      layers: prev.layers
        .filter((l) => l.id !== skyLayer.id)
        .map((l) =>
          l.id === targetId && l.kind === 'image'
            ? { ...l, skyForegroundMatch: null }
            : l,
        ),
      selectedLayerId: targetId ?? prev.layers[0]?.id ?? null,
    }));
    showToast('Removed Sky layer and restored original lighting.');
  }, [skyLayer, commitDocChange, showToast]);

  // ============================================================
  // Shapes, Frames, Borders & Text (105 Presets + Text Box)
  // ============================================================

  const handleAddShape = useCallback(
    (kind: ShapeKind) => {
      setActiveTool('select');
      const isLinear = kind === 'line' || kind === 'arrow';
      const w = isLinear ? 320 : kind === 'badge' ? 240 : 220;
      const h = isLinear ? 32 : kind === 'badge' ? 68 : kind === 'ellipse' ? 160 : 220;
      const center = stageRef.current?.getViewportCenter() ?? {
        x: Math.round(state.docWidth / 2),
        y: Math.round(state.docHeight / 2),
      };
      const shapeLayer: ShapeLayer = {
        id: createLayerId('shape'),
        name: `${kind.replace('-', ' ')} ${state.layers.length + 1}`,
        kind: 'shape',
        shapeKind: kind,
        visible: true,
        locked: false,
        opacity: 100,
        blendMode: 'normal',
        x: Math.round(center.x - w / 2),
        y: Math.round(center.y - h / 2),
        width: w,
        height: h,
        rotation: 0,
        flipX: false,
        flipY: false,
        fillColor: activeKit.accentColor || '#3b82f6',
        fillEnabled: !isLinear,
        strokeColor: isLinear ? activeKit.accentColor || '#38bdf8' : '#ffffff',
        strokeWidth: isLinear ? 5 : 0,
        cornerRadius: kind === 'rounded-rect' ? 24 : 0,
        sides: kind === 'polygon' ? 6 : 5,
      };
      commitDocChange((prev) => ({
        ...prev,
        layers: [...prev.layers, shapeLayer],
        selectedLayerId: shapeLayer.id,
      }));
      setRightCollapsed(false);
    },
    [state.docWidth, state.docHeight, state.layers.length, activeKit.accentColor, commitDocChange],
  );

  const handleApplyFrameMask = useCallback(
    (frameMask: FrameMaskKind) => {
      if (!targetImageLayer) return;
      handleUpdateLayer(targetImageLayer.id, { frameMask });
      showToast(frameMask === 'none' ? 'Cleared photo frame mask.' : `Applied ${frameMask} frame.`);
    },
    [targetImageLayer, handleUpdateLayer, showToast],
  );

  const handleUpdateBorder = useCallback(
    (patch: Partial<DocumentBorderConfig>) => {
      commitDocChange((prev) => ({
        ...prev,
        border: { ...DEFAULT_DOCUMENT_BORDER, ...(prev.border ?? {}), ...patch },
      }));
    },
    [commitDocChange],
  );

  const handleAddTextBox = useCallback(() => {
    setActiveTool('select');
    const w = Math.min(620, Math.round(state.docWidth * 0.65));
    const h = 96;
    const center = stageRef.current?.getViewportCenter() ?? {
      x: Math.round(state.docWidth / 2),
      y: Math.round(state.docHeight / 2),
    };
    const textLayer: TextLayer = {
      id: createLayerId('text'),
      name: `Text ${state.layers.filter((l) => l.kind === 'text').length + 1}`,
      kind: 'text',
      visible: true,
      locked: false,
      opacity: 100,
      blendMode: 'normal',
      x: Math.round(center.x - w / 2),
      y: Math.round(center.y - h / 2),
      width: w,
      height: h,
      rotation: 0,
      flipX: false,
      flipY: false,
      text: 'Double-click to edit text',
      fontFamily: activeKit.fonts.heading || '"Space Grotesk", sans-serif',
      fontSize: 54,
      fontWeight: 700,
      fontStyle: 'normal',
      color:
        state.backgroundColor === '#ffffff' || state.backgroundColor === '#f8fafc'
          ? '#0f172a'
          : '#ffffff',
      align: 'center',
      lineHeight: 1.18,
      letterSpacing: -0.5,
    };
    commitDocChange((prev) => ({
      ...prev,
      layers: [...prev.layers, textLayer],
      selectedLayerId: textLayer.id,
    }));
    setRightCollapsed(false);
    showToast('Added text box. Double-click on canvas to edit inline.');
  }, [
    state.docWidth,
    state.docHeight,
    state.layers,
    state.backgroundColor,
    activeKit.fonts.heading,
    commitDocChange,
    showToast,
  ]);

  const handleAddStyledTextPreset = useCallback(
    (preset: TextPreset) => {
      setActiveTool('select');
      const scale = Math.max(0.75, Math.min(1.4, state.docWidth / 1080));
      const totalH = preset.lines.reduce(
        (acc, l) => acc + Math.round(l.fontSize * scale * 1.32),
        0,
      );
      const center = stageRef.current?.getViewportCenter() ?? {
        x: Math.round(state.docWidth / 2),
        y: Math.round(state.docHeight / 2),
      };
      let cursorY = Math.round(center.y - totalH / 2);

      const newLayers: TextLayer[] = preset.lines.map((line, idx) => {
        const fontSize = Math.round(line.fontSize * scale);
        const padX = line.backgroundColor ? Math.round((line.paddingX ?? 16) * scale) : 0;
        const padY = line.backgroundColor ? Math.round((line.paddingY ?? 8) * scale) : 0;
        const h = Math.max(48, Math.round(fontSize * 1.34) + padY * 2);
        const w = Math.min(
          Math.round(state.docWidth * 0.86),
          Math.max(260, Math.round(line.text.length * fontSize * 0.72 + 56 + padX * 2)),
        );
        const layer: TextLayer = {
          id: createLayerId('text'),
          name: `${preset.name}${preset.lines.length > 1 ? ` ${idx + 1}` : ''}`,
          kind: 'text',
          visible: true,
          locked: false,
          opacity: 100,
          blendMode: 'normal',
          x: Math.round(center.x - w / 2),
          y: cursorY,
          width: w,
          height: h,
          rotation: line.rotation ?? 0,
          flipX: false,
          flipY: false,
          text: line.text,
          textTransform: line.uppercase ? 'uppercase' : 'none',
          fontFamily: line.fontFamily,
          fontSize,
          fontWeight: line.fontWeight,
          fontStyle: line.italic ? 'italic' : 'normal',
          color: line.color,
          align: 'center',
          lineHeight: 1.15,
          letterSpacing: line.letterSpacing ?? 0,
          strokeColor: line.strokeColor,
          strokeWidth: line.strokeWidth,
          bgEnabled: Boolean(line.backgroundColor),
          bgColor: line.backgroundColor,
          bgPaddingX: padX || 14,
          bgPaddingY: padY || 6,
          bgRadius: line.borderRadius ?? 12,
          shadow: line.shadowColor
            ? {
                enabled: true,
                color: line.shadowColor,
                blur: line.shadowBlur ?? 12,
                offsetX: line.shadowOffsetX ?? 0,
                offsetY: line.shadowOffsetY ?? 4,
                opacity: 0.75,
              }
            : undefined,
        };
        cursorY += h + Math.round(6 * scale);
        return layer;
      });

      commitDocChange((prev) => ({
        ...prev,
        layers: [...prev.layers, ...newLayers],
        selectedLayerId: newLayers[0]?.id ?? prev.selectedLayerId,
      }));
      setRightCollapsed(false);
      showToast(`Added "${preset.name}" text preset.`);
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
            isRawPhotoFile(list[i]) ? await decodeFileIfRaw(list[i]) : list[i],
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
          // Skip unreadable file
        }
      }

      if (added.length === 0) return;

      const uploadedTitle = titleFromFilename(list[0].name);
      setProjectName(uploadedTitle);
      setProjectPhotos((prev) =>
        prev.map((p) => (p.id === activePhotoId ? { ...p, title: uploadedTitle } : p)),
      );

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
      showToast(`Imported "${uploadedTitle}".`);
    },
    [activePhotoId, state.docWidth, state.docHeight, commitDocChange, setProjectName, showToast],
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

  // ============================================================
  // Lightroom-Style Multi-Photo Filmstrip & Stock 100 Actions
  // ============================================================

  // Keep the active filmstrip entry's edited badge & thumbnail in sync with live edits
  useEffect(() => {
    const liveSnap = extractSnapshot(state);
    const liveEdited = isSnapshotEdited(liveSnap);
    const liveThumb = getSnapshotThumbUrl(liveSnap);
    setProjectPhotos((prev) =>
      prev.map((item) => {
        if (item.id !== activePhotoId) return item;
        const nextThumb =
          item.source === 'stock'
            ? item.thumbUrl
            : liveThumb !== FALLBACK_CANVAS_THUMB
              ? liveThumb
              : item.thumbUrl;
        if (
          item.edited === liveEdited &&
          item.thumbUrl === nextThumb &&
          item.width === liveSnap.docWidth &&
          item.height === liveSnap.docHeight
        ) {
          return item;
        }
        return {
          ...item,
          thumbUrl: nextThumb,
          width: liveSnap.docWidth,
          height: liveSnap.docHeight,
          edited: liveEdited,
        };
      }),
    );
  }, [state, activePhotoId]);

  const importedPhotos = useMemo(
    () => projectPhotos.filter((p) => p.source === 'imported'),
    [projectPhotos],
  );

  const handleToggleFilmstripCollapsed = useCallback(() => {
    setFilmstripCollapsed((prev) => {
      const next = !prev;
      try {
        window.localStorage.setItem(FILMSTRIP_COLLAPSED_KEY, String(next));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const handleToggleFavorite = useCallback((id: string) => {
    setFavoriteIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      try {
        window.localStorage.setItem(PHOTO_FAVORITES_KEY, JSON.stringify([...next]));
      } catch {
        // ignore storage errors
      }
      return next;
    });
  }, []);

  const catalogEntriesRef = useRef<
    Map<string, import('../features/photo/photoCatalogIdb').PersistedPhotoCatalogEntry>
  >(new Map());
  const catalogHydratedRef = useRef(false);
  const catalogSaveTimerRef = useRef<number | null>(null);
  const activePhotoIdRef = useRef(activePhotoId);
  activePhotoIdRef.current = activePhotoId;

  const activateSnapshot = useCallback(
    (snap: PhotoDocumentSnapshot, nextId: string, nextTitle?: string) => {
      interactionSnapshotRef.current = null;
      setCropRect(null);
      setStraightenDeg(0);
      setShowBefore(false);
      setPast([]);
      setFuture([]);
      setActivePhotoId(nextId);
      const saved = catalogEntriesRef.current.get(nextId);
      const imgLayer0 = snap.layers.find((l) => l.kind === 'image');
      const snapAdj = imgLayer0?.adjustments
        ? { ...DEFAULT_ADJUSTMENTS, ...snap.adjustments, ...imgLayer0.adjustments }
        : snap.adjustments;
      const shouldApplySaved =
        saved &&
        isNeutralAdjustments(snapAdj) &&
        !snap.activePresetId &&
        (saved.adjustments || saved.localMasks || saved.activePresetId !== undefined);
      const mergedSnap: PhotoDocumentSnapshot = shouldApplySaved
        ? {
            ...snap,
            adjustments: saved.adjustments
              ? { ...DEFAULT_ADJUSTMENTS, ...saved.adjustments }
              : snap.adjustments,
            layers: snap.layers.map((l) =>
              l.kind === 'image'
                ? {
                    ...l,
                    adjustments: saved.adjustments
                      ? { ...DEFAULT_ADJUSTMENTS, ...saved.adjustments }
                      : l.adjustments,
                    localMasks: saved.localMasks ?? l.localMasks,
                  }
                : l,
            ),
            activePresetId:
              saved.activePresetId !== undefined ? saved.activePresetId : snap.activePresetId,
          }
        : snap;
      setProjectState((prev) => ({
        ...prev,
        ...mergedSnap,
      }));
      if (nextTitle) {
        setProjectName(nextTitle);
      }
      window.requestAnimationFrame(() =>
        stageRef.current?.fitToScreen(mergedSnap.docWidth, mergedSnap.docHeight),
      );
    },
    [setProjectState, setProjectName],
  );

  const projectPhotosRef = useRef(projectPhotos);
  projectPhotosRef.current = projectPhotos;

  const activeFullBlobUrlRef = useRef<string | null>(null);
  const pendingSyncedEditsRef = useRef<Map<string, CopiedPhotoEdits>>(new Map());
  const visiblePhotoIdsRef = useRef<string[]>([]);
  const [autoAdvance, setAutoAdvance] = useState(false);

  useEffect(() => {
    return () => {
      revokeManagedBlobUrl(activeFullBlobUrlRef.current);
      activeFullBlobUrlRef.current = null;
    };
  }, []);

  const getCatalogKeyForPhoto = useCallback((photo: FilmstripPhotoItem | undefined, fallbackId: string): string => {
    if (photo?.sourceFile) {
      return `file::${photo.sourceFile.name.trim().toLowerCase()}::${photo.sourceFile.size}`;
    }
    return photo?.id || fallbackId;
  }, []);

  // Hydrate persistent local catalog (flags, ratings, adjustments, masks) from IndexedDB on mount
  useEffect(() => {
    let cancelled = false;
    void import('../features/photo/photoCatalogIdb')
      .then((mod) => mod.getAllCatalogEntries())
      .then((entries) => {
        if (cancelled) return;
        catalogEntriesRef.current = entries;
        catalogHydratedRef.current = true;
        if (entries.size === 0) return;

        // Restore persisted flags & ratings into photoMetaMap
        setPhotoMetaMap((prev) => {
          const next = { ...prev };
          for (const [key, saved] of entries.entries()) {
            const existing = next[key] ?? { flag: 'none' as PhotoFlag, rating: 0 };
            next[key] = {
              ...existing,
              flag: saved.flag ?? existing.flag,
              rating: typeof saved.rating === 'number' ? saved.rating : existing.rating,
            };
          }
          return next;
        });

        // Restore persisted adjustments/masks on cached filmstrip snapshots
        setProjectPhotos((prev) =>
          prev.map((item) => {
            const key = getCatalogKeyForPhoto(item, item.id);
            const saved = entries.get(key);
            if (!saved || !item.snapshot) return item;
            return {
              ...item,
              snapshot: {
                ...item.snapshot,
                adjustments: saved.adjustments
                  ? { ...DEFAULT_ADJUSTMENTS, ...saved.adjustments }
                  : item.snapshot.adjustments,
                layers: item.snapshot.layers.map((l) =>
                  l.kind === 'image'
                    ? {
                        ...l,
                        adjustments: saved.adjustments
                          ? { ...DEFAULT_ADJUSTMENTS, ...saved.adjustments }
                          : l.adjustments,
                        localMasks: saved.localMasks ?? l.localMasks,
                      }
                    : l,
                ),
                activePresetId:
                  saved.activePresetId !== undefined
                    ? saved.activePresetId
                    : item.snapshot.activePresetId,
              },
            };
          }),
        );

        const activeSaved = entries.get(activePhotoIdRef.current);
        if (
          activeSaved &&
          (activeSaved.adjustments || activeSaved.localMasks || activeSaved.activePresetId !== undefined)
        ) {
          setProjectState((prev) => ({
            ...prev,
            adjustments: activeSaved.adjustments
              ? { ...DEFAULT_ADJUSTMENTS, ...activeSaved.adjustments }
              : prev.adjustments,
            layers: prev.layers.map((l) =>
              l.kind === 'image'
                ? {
                    ...l,
                    adjustments: activeSaved.adjustments
                      ? { ...DEFAULT_ADJUSTMENTS, ...activeSaved.adjustments }
                      : l.adjustments,
                    localMasks: activeSaved.localMasks ?? l.localMasks,
                  }
                : l,
            ),
            activePresetId:
              activeSaved.activePresetId !== undefined
                ? activeSaved.activePresetId
                : prev.activePresetId,
          }));
        }
      })
      .catch(() => {
        catalogHydratedRef.current = true;
      });
    return () => {
      cancelled = true;
    };
    // Run once on mount to hydrate saved catalog
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Debounced auto-save of active photo edits, masks, flag & rating to IndexedDB
  const activeFilmstripPhoto = useMemo(
    () => projectPhotos.find((p) => p.id === activePhotoId),
    [projectPhotos, activePhotoId],
  );
  const activeMeta = photoMetaMap[activePhotoId];
  const activeFlag: PhotoFlag = activeMeta?.flag ?? 'none';
  const activeRating = activeMeta?.rating ?? 0;
  const activeImageMasks = targetImageLayer?.localMasks;
  const activeLayerAdjustments = targetImageLayer?.adjustments;

  useEffect(() => {
    if (!catalogHydratedRef.current || !activePhotoId) return;
    const photoKey = getCatalogKeyForPhoto(activeFilmstripPhoto, activePhotoId);
    const mergedAdj: ColorAdjustments = {
      ...DEFAULT_ADJUSTMENTS,
      ...state.adjustments,
      ...(activeLayerAdjustments ?? {}),
    };
    const hasEdits =
      !isNeutralAdjustments(mergedAdj) ||
      Boolean(activeImageMasks && activeImageMasks.length > 0) ||
      Boolean(state.activePresetId) ||
      activeFlag !== 'none' ||
      activeRating > 0;

    if (!hasEdits && !catalogEntriesRef.current.has(photoKey)) return;

    if (catalogSaveTimerRef.current) {
      window.clearTimeout(catalogSaveTimerRef.current);
    }
    catalogSaveTimerRef.current = window.setTimeout(() => {
      const entry: import('../features/photo/photoCatalogIdb').PersistedPhotoCatalogEntry = {
        photoKey,
        flag: activeFlag,
        rating: activeRating,
        adjustments: mergedAdj,
        localMasks: activeImageMasks,
        activePresetId: state.activePresetId ?? null,
        updatedAt: Date.now(),
      };
      catalogEntriesRef.current.set(photoKey, entry);
      void import('../features/photo/photoCatalogIdb').then((mod) => mod.saveCatalogEntry(entry));
    }, 320);

    return () => {
      if (catalogSaveTimerRef.current) {
        window.clearTimeout(catalogSaveTimerRef.current);
        catalogSaveTimerRef.current = null;
      }
    };
  }, [
    activeFilmstripPhoto,
    activeFlag,
    activeImageMasks,
    activeLayerAdjustments,
    activePhotoId,
    activeRating,
    getCatalogKeyForPhoto,
    state.activePresetId,
    state.adjustments,
  ]);

  const handleClearLocalCatalog = useCallback(async () => {
    try {
      const mod = await import('../features/photo/photoCatalogIdb');
      await mod.clearPhotoCatalog();
      catalogEntriesRef.current.clear();
      setPhotoMetaMap({});
      try {
        window.localStorage.removeItem('gleedwave_photo_meta_v1');
      } catch {
        // ignore
      }
      showToast('Local catalog cleared.');
    } catch {
      showToast('Failed to clear local catalog.');
    }
  }, [showToast]);

  const buildSnapshotFromFile = useCallback(
    async (file: File, title: string): Promise<{ snap: PhotoDocumentSnapshot; objectUrl: string; width: number; height: number }> => {
      const renderableFile = isRawPhotoFile(file) ? await decodeFileIfRaw(file) : file;
      const objectUrl = URL.createObjectURL(renderableFile);
      try {
        const { width, height } = await readImageDimensions(objectUrl);
        const fileKey = `file::${file.name.trim().toLowerCase()}::${file.size}`;
        const saved = catalogEntriesRef.current.get(fileKey);
        const fullLayer: ImageLayer = {
          id: createLayerId('img'),
          kind: 'image',
          name: title,
          x: 0,
          y: 0,
          width,
          height,
          naturalWidth: width,
          naturalHeight: height,
          rotation: 0,
          opacity: 100,
          blendMode: 'normal',
          visible: true,
          locked: false,
          flipX: false,
          flipY: false,
          src: objectUrl,
          adjustments: saved?.adjustments
            ? { ...DEFAULT_ADJUSTMENTS, ...saved.adjustments }
            : undefined,
          localMasks: saved?.localMasks,
        };
        const snap: PhotoDocumentSnapshot = {
          docWidth: width,
          docHeight: height,
          backgroundColor: '#09090b',
          transparentBackground: false,
          border: { ...DEFAULT_DOCUMENT_BORDER },
          layers: [fullLayer],
          selectedLayerId: fullLayer.id,
          adjustments: saved?.adjustments
            ? { ...DEFAULT_ADJUSTMENTS, ...saved.adjustments }
            : { ...DEFAULT_ADJUSTMENTS },
          activePresetId: saved?.activePresetId ?? null,
        };
        return { snap, objectUrl, width, height };
      } catch (err) {
        revokeManagedBlobUrl(objectUrl);
        throw err;
      }
    },
    [],
  );

  const handleSelectProjectPhoto = useCallback(
    (targetId: string) => {
      if (targetId === activePhotoId) return;
      const currentSnap = extractSnapshot(stateRef.current);
      const currentEdited = isSnapshotEdited(currentSnap);

      const prevItem = projectPhotosRef.current.find((item) => item.id === activePhotoId);
      const found = projectPhotosRef.current.find((item) => item.id === targetId);
      const targetSnapshot = found?.snapshot ?? null;
      const targetTitle = found?.title;

      // Release full-res object URL of an unedited lazy-imported photo when switching away
      const shouldReleasePrev = Boolean(prevItem?.sourceFile && !currentEdited);
      if (shouldReleasePrev && activeFullBlobUrlRef.current) {
        revokeManagedBlobUrl(activeFullBlobUrlRef.current);
        activeFullBlobUrlRef.current = null;
      }

      setProjectPhotos((prev) =>
        prev.map((item) =>
          item.id === activePhotoId
            ? {
                ...item,
                snapshot: shouldReleasePrev ? undefined : currentSnap,
                edited: currentEdited,
                width: currentSnap.docWidth || item.width,
                height: currentSnap.docHeight || item.height,
              }
            : item,
        ),
      );

      if (targetSnapshot) {
        activateSnapshot(targetSnapshot, targetId, targetTitle);
        return;
      }

      if (found?.sourceFile) {
        void buildSnapshotFromFile(found.sourceFile, found.title)
          .then(({ snap, objectUrl, width, height }) => {
            activeFullBlobUrlRef.current = objectUrl;
            const pending = pendingSyncedEditsRef.current.get(targetId);
            let finalSnap = snap;
            if (pending) {
              pendingSyncedEditsRef.current.delete(targetId);
              finalSnap = {
                ...snap,
                layers: snap.layers.map((l) =>
                  l.kind === 'image'
                    ? {
                        ...l,
                        adjustments: { ...DEFAULT_ADJUSTMENTS, ...(l.adjustments ?? {}), ...pending.adjustments },
                        activeLut:
                          pending.mask && !pending.mask.preset
                            ? l.activeLut
                            : pending.activeLut
                              ? { ...pending.activeLut }
                              : null,
                      }
                    : l,
                ),
                activePresetId:
                  pending.mask && !pending.mask.preset
                    ? snap.activePresetId
                    : pending.activeLut?.id ?? null,
              };
            }
            setProjectPhotos((prev) =>
              prev.map((item) =>
                item.id === targetId
                  ? {
                      ...item,
                      width,
                      height,
                      fullUrl: objectUrl,
                      snapshot: pending ? finalSnap : item.snapshot,
                      edited: pending ? true : item.edited,
                    }
                  : item,
              ),
            );
            activateSnapshot(finalSnap, targetId, found.title);
          })
          .catch(() => {
            showToast(`Could not load "${found.title}".`);
          });
      }
    },
    [activePhotoId, activateSnapshot, buildSnapshotFromFile, showToast],
  );

  const handleOpenStockAsBase = useCallback(
    (item: PhotoLibraryItem) => {
      if (item.id === activePhotoId) {
        showToast(`"${item.title}" is already open.`);
        return;
      }
      const currentSnap = extractSnapshot(stateRef.current);
      const currentEdited = isSnapshotEdited(currentSnap);

      const existing = projectPhotosRef.current.find((p) => p.id === item.id);
      const nextSnap = existing?.snapshot ?? buildStockPhotoSnapshot(item);

      setProjectPhotos((prev) => {
        const saved = prev.map((p) =>
          p.id === activePhotoId
            ? {
                ...p,
                snapshot: currentSnap,
                edited: currentEdited,
                width: currentSnap.docWidth,
                height: currentSnap.docHeight,
              }
            : p,
        );
        if (saved.some((p) => p.id === item.id)) {
          return saved;
        }
        const entry: FilmstripPhotoItem = {
          id: item.id,
          title: item.title,
          source: 'stock',
          thumbUrl: item.thumbUrl,
          fullUrl: item.fullUrl,
          width: item.width,
          height: item.height,
          stockId: item.id,
          snapshot: nextSnap,
          edited: false,
        };
        return [...saved, entry];
      });

      activateSnapshot(nextSnap, item.id, item.title);
      showToast(`Opened "${item.title}" as base photo.`);
    },
    [activePhotoId, activateSnapshot, showToast],
  );

  const addRemoteOrLocalAsLayer = useCallback(
    (title: string, src: string, naturalWidth: number, naturalHeight: number) => {
      const docW = stateRef.current.docWidth;
      const docH = stateRef.current.docHeight;
      const scale = Math.min((docW * 0.72) / Math.max(1, naturalWidth), (docH * 0.72) / Math.max(1, naturalHeight), 1);
      const w = Math.max(48, Math.round(naturalWidth * scale));
      const h = Math.max(48, Math.round(naturalHeight * scale));
      const layer: ImageLayer = {
        id: createLayerId('img'),
        name: title,
        kind: 'image',
        visible: true,
        locked: false,
        opacity: 100,
        blendMode: 'normal',
        x: Math.round((docW - w) / 2),
        y: Math.round((docH - h) / 2),
        width: w,
        height: h,
        rotation: 0,
        flipX: false,
        flipY: false,
        src,
        naturalWidth,
        naturalHeight,
        adjustments: { ...DEFAULT_ADJUSTMENTS },
        activeLut: null,
      };
      commitDocChange((prev) => ({
        ...prev,
        layers: [...prev.layers, layer],
        selectedLayerId: layer.id,
      }));
      setRightCollapsed(false);
      showToast(`Added "${title}" as a layer.`);
    },
    [commitDocChange, showToast],
  );

  const handleAddStockAsLayer = useCallback(
    (item: PhotoLibraryItem) => {
      addRemoteOrLocalAsLayer(item.title, item.fullUrl, item.width, item.height);
    },
    [addRemoteOrLocalAsLayer],
  );

  const handleOpenImportedAsBase = useCallback(
    (item: FilmstripPhotoItem) => {
      handleSelectProjectPhoto(item.id);
    },
    [handleSelectProjectPhoto],
  );

  const handleAddImportedAsLayer = useCallback(
    (item: FilmstripPhotoItem) => {
      addRemoteOrLocalAsLayer(item.title, item.fullUrl, item.width, item.height);
    },
    [addRemoteOrLocalAsLayer],
  );

  const dragDepthRef = useRef(0);
  const [isDragOverlayVisible, setIsDragOverlayVisible] = useState(false);
  const [pendingImportFiles, setPendingImportFiles] = useState<File[] | null>(null);
  const [skipImportReview, setSkipImportReview] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem('gleedwave_photo_skip_import_review') === '1';
    } catch {
      return false;
    }
  });
  const [filmstripImportProgress, setFilmstripImportProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);
  const [filmstripOpenSignal, setFilmstripOpenSignal] = useState(0);
  const postImportThumbAbortRef = useRef<AbortController | null>(null);
  const ownedFilmstripThumbUrlsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const ownedThumbs = ownedFilmstripThumbUrlsRef.current;
    return () => {
      postImportThumbAbortRef.current?.abort();
      postImportThumbAbortRef.current = null;
      ownedThumbs.forEach((url) => revokeManagedBlobUrl(url));
      ownedThumbs.clear();
    };
  }, []);

  const handleChangeSkipImportReview = useCallback((next: boolean) => {
    setSkipImportReview(next);
    try {
      window.localStorage.setItem('gleedwave_photo_skip_import_review', next ? '1' : '0');
    } catch {
      // ignore storage quota / private mode
    }
  }, []);

  const existingDuplicateKeys = useMemo(() => {
    const keys = new Set<string>();
    for (const item of projectPhotos) {
      if (item.sourceFile) {
        keys.add(getFileDuplicateKey(item.sourceFile));
      }
    }
    return keys;
  }, [projectPhotos]);

  const commitBatchImport = useCallback(
    async (
      selectedFiles: File[],
      mode: PhotoImportBatchMode,
      pregeneratedThumbs?: Map<File, GeneratedThumbInfo>,
    ) => {
      const list = selectedFiles.filter(isSupportedImportImageFile);
      if (list.length === 0) return;

      const currentSnap = extractSnapshot(stateRef.current);
      const currentEdited = isSnapshotEdited(currentSnap);
      const workspaceWasEmpty = stateRef.current.layers.length === 0;
      const shouldAutoOpenFirst = workspaceWasEmpty || mode === 'replace';

      // Store lightweight File handles immediately so 100–1,000+ photo imports never spike RAM.
      const created: FilmstripPhotoItem[] = list.map((file) => {
        const pre = pregeneratedThumbs?.get(file);
        if (pre?.thumbUrl) {
          ownedFilmstripThumbUrlsRef.current.add(pre.thumbUrl);
        }
        return {
          id: createLayerId('photo'),
          title: titleFromFilename(file.name, 'Imported Photo'),
          source: 'imported',
          thumbUrl: pre?.thumbUrl ?? '',
          fullUrl: '',
          width: pre?.width ?? 0,
          height: pre?.height ?? 0,
          sourceFile: file,
          edited: false,
        };
      });

      const first = created[0];
      if (shouldAutoOpenFirst && first) {
        try {
          const [{ snap, objectUrl, width, height }, thumb] = await Promise.all([
            buildSnapshotFromFile(list[0], first.title),
            first.thumbUrl
              ? Promise.resolve(null)
              : createSmallThumbnailUrl(list[0], 240).catch(() => null),
          ]);
          if (activeFullBlobUrlRef.current) {
            revokeManagedBlobUrl(activeFullBlobUrlRef.current);
          }
          activeFullBlobUrlRef.current = objectUrl;
          first.width = width;
          first.height = height;
          first.fullUrl = objectUrl;
          if (!first.thumbUrl && thumb?.thumbUrl) {
            ownedFilmstripThumbUrlsRef.current.add(thumb.thumbUrl);
            first.thumbUrl = thumb.thumbUrl;
          }
          first.snapshot = snap;

          if (mode === 'replace') {
            // Revoke stale filmstrip thumbnail blob URLs from previous batch
            const keepUrls = new Set(created.map((c) => c.thumbUrl).filter(Boolean));
            ownedFilmstripThumbUrlsRef.current.forEach((url) => {
              if (!keepUrls.has(url)) {
                revokeManagedBlobUrl(url);
                ownedFilmstripThumbUrlsRef.current.delete(url);
              }
            });
            setProjectPhotos(created);
          } else {
            setProjectPhotos((prev) => [
              ...prev.map((p) =>
                p.id === activePhotoId
                  ? { ...p, snapshot: currentSnap, edited: currentEdited }
                  : p,
              ),
              ...created,
            ]);
          }
          activateSnapshot(snap, first.id, first.title);
        } catch {
          showToast('Could not import selected image.');
          return;
        }
      } else {
        // Keep current photo & Before/After state intact; append lazy entries to filmstrip.
        setProjectPhotos((prev) => [...prev, ...created]);
      }

      setFilmstripOpenSignal((n) => n + 1);
      showToast(
        `Imported ${created.length} photo${created.length === 1 ? '' : 's'} to filmstrip.`,
      );

      // Populate any remaining missing thumbnails asynchronously in small concurrent batches
      const missingItems = created.filter((item) => !item.thumbUrl && item.sourceFile);
      if (missingItems.length > 0) {
        postImportThumbAbortRef.current?.abort();
        const controller = new AbortController();
        postImportThumbAbortRef.current = controller;

        const idByFile = new Map<File, string[]>();
        const filesToThumb: File[] = [];
        for (const item of missingItems) {
          if (!item.sourceFile) continue;
          const existingIds = idByFile.get(item.sourceFile);
          if (existingIds) {
            existingIds.push(item.id);
          } else {
            idByFile.set(item.sourceFile, [item.id]);
            filesToThumb.push(item.sourceFile);
          }
        }

        let completed = 0;
        const total = filesToThumb.length;
        setFilmstripImportProgress({ done: 0, total });

        void runBatchedThumbnailQueue(
          filesToThumb,
          (file, result) => {
            if (controller.signal.aborted) {
              if (result?.thumbUrl) revokeManagedBlobUrl(result.thumbUrl);
              return;
            }
            completed += 1;
            if (result?.thumbUrl) {
              ownedFilmstripThumbUrlsRef.current.add(result.thumbUrl);
              const ids = new Set(idByFile.get(file) ?? []);
              setProjectPhotos((prev) =>
                prev.map((p) =>
                  ids.has(p.id)
                    ? {
                        ...p,
                        thumbUrl: result.thumbUrl,
                        width: p.width || result.width,
                        height: p.height || result.height,
                      }
                    : p,
                ),
              );
            }
            setFilmstripImportProgress(
              completed >= total ? null : { done: completed, total },
            );
          },
          { concurrency: 5, maxEdge: 240, signal: controller.signal },
        ).finally(() => {
          if (!controller.signal.aborted) {
            setFilmstripImportProgress(null);
          }
        });
      }
    },
    [activePhotoId, activateSnapshot, buildSnapshotFromFile, showToast],
  );

  const handleIncomingImportFiles = useCallback(
    (incoming: File[]) => {
      const valid = incoming.filter(isSupportedImportImageFile);
      if (valid.length === 0) {
        showToast('No supported image files found (JPG, PNG, WebP, HEIC/AVIF).');
        return;
      }
      if (skipImportReview) {
        void commitBatchImport(valid, 'append');
        return;
      }
      setPendingImportFiles(valid);
    },
    [commitBatchImport, showToast, skipImportReview],
  );

  const handleWorkspaceDragEnter = useCallback((e: DragEvent<HTMLDivElement>) => {
    if (!hasFileDragPayload(e.dataTransfer)) return;
    e.preventDefault();
    dragDepthRef.current += 1;
    setIsDragOverlayVisible(true);
  }, []);

  const handleWorkspaceDragOver = useCallback((e: DragEvent<HTMLDivElement>) => {
    if (!hasFileDragPayload(e.dataTransfer)) return;
    e.preventDefault();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = 'copy';
    }
  }, []);

  const handleWorkspaceDragLeave = useCallback((e: DragEvent<HTMLDivElement>) => {
    if (!hasFileDragPayload(e.dataTransfer)) return;
    e.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragOverlayVisible(false);
    }
  }, []);

  const handleWorkspaceDrop = useCallback(
    (e: DragEvent<HTMLDivElement>) => {
      if (!hasFileDragPayload(e.dataTransfer)) return;
      e.preventDefault();
      dragDepthRef.current = 0;
      setIsDragOverlayVisible(false);
      void extractImageFilesFromDataTransfer(e.dataTransfer).then((files) => {
        handleIncomingImportFiles(files);
      });
    },
    [handleIncomingImportFiles],
  );

  const handleFilmstripFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      handleIncomingImportFiles(Array.from(e.target.files));
      e.target.value = '';
    }
  };

  const filterAdjustmentsByMask = useCallback(
    (source: Partial<ColorAdjustments>, mask: CopySettingsMask): Partial<ColorAdjustments> => {
      const out: Partial<ColorAdjustments> = {};
      if (mask.lightTone) {
        out.exposure = source.exposure ?? 0;
        out.contrast = source.contrast ?? 0;
        out.highlights = source.highlights ?? 0;
        out.shadows = source.shadows ?? 0;
        out.whites = source.whites ?? 0;
        out.blacks = source.blacks ?? 0;
        out.levelsBlack = source.levelsBlack ?? 0;
        out.levelsMid = source.levelsMid ?? 1;
        out.levelsWhite = source.levelsWhite ?? 255;
      }
      if (mask.colorPoint) {
        out.temperature = source.temperature ?? 0;
        out.tint = source.tint ?? 0;
        out.vibrance = source.vibrance ?? 0;
        out.saturation = source.saturation ?? 0;
        out.whiteBalance = source.whiteBalance ?? 'as-shot';
        if (source.hsl) out.hsl = structuredClone(source.hsl);
        if (source.pointColor) out.pointColor = { ...source.pointColor, targetRgb: [...source.pointColor.targetRgb] as [number, number, number] };
      }
      if (mask.toneCurve && source.toneCurve) {
        out.toneCurve = structuredClone(source.toneCurve);
      }
      if (mask.colorWheels && source.colorGrading) {
        out.colorGrading = structuredClone(source.colorGrading);
      }
      if (mask.detailEffects) {
        out.texture = source.texture ?? 0;
        out.clarity = source.clarity ?? 0;
        out.dehaze = source.dehaze ?? 0;
        out.sharpen = source.sharpen ?? 0;
        out.sharpenRadius = source.sharpenRadius ?? 1.5;
        out.sharpenDetail = source.sharpenDetail ?? 25;
        out.sharpenMasking = source.sharpenMasking ?? 0;
        out.noiseReduction = source.noiseReduction ?? 0;
        out.colorNoiseReduction = source.colorNoiseReduction ?? 0;
        out.vignette = source.vignette ?? 0;
        out.grain = source.grain ?? 0;
        out.fade = source.fade ?? 0;
        out.blur = source.blur ?? 0;
        out.glow = source.glow ?? 0;
        out.sepia = source.sepia ?? 0;
        out.grayscale = source.grayscale ?? 0;
      }
      return out;
    },
    [],
  );

  const applyEditsToSnapshot = useCallback(
    (
      snap: PhotoDocumentSnapshot,
      adj: Partial<ColorAdjustments>,
      lut: ActiveLutState | null,
      mask?: CopySettingsMask,
    ): PhotoDocumentSnapshot => {
      let appliedToLayer = false;
      const applyPreset = mask ? mask.preset : true;
      const nextLayers = snap.layers.map((l) => {
        if (l.kind === 'image') {
          appliedToLayer = true;
          const prevAdj = { ...DEFAULT_ADJUSTMENTS, ...(l.adjustments ?? {}) };
          return {
            ...l,
            adjustments: { ...prevAdj, ...adj },
            activeLut: applyPreset ? (lut ? { ...lut } : null) : l.activeLut,
          };
        }
        return l;
      });
      return {
        ...snap,
        layers: nextLayers,
        adjustments: appliedToLayer
          ? { ...DEFAULT_ADJUSTMENTS }
          : { ...DEFAULT_ADJUSTMENTS, ...snap.adjustments, ...adj },
        activePresetId: applyPreset ? (lut?.id ?? null) : snap.activePresetId,
      };
    },
    [],
  );

  const handleCopyEdits = useCallback(
    (photoId?: string, mask: CopySettingsMask = DEFAULT_COPY_SETTINGS_MASK) => {
      const targetId = photoId ?? activePhotoId;
      let rawAdj: Partial<ColorAdjustments> = { ...DEFAULT_ADJUSTMENTS };
      let lut: ActiveLutState | null = null;
      let sourceTitle = projectName;

      if (targetId === activePhotoId) {
        if (targetImageLayer) {
          rawAdj = { ...DEFAULT_ADJUSTMENTS, ...(targetImageLayer.adjustments ?? {}) };
          lut = targetImageLayer.activeLut ? { ...targetImageLayer.activeLut } : null;
          sourceTitle = targetImageLayer.name || projectName;
        } else {
          rawAdj = { ...stateRef.current.adjustments };
        }
      } else {
        const entry = projectPhotos.find((p) => p.id === targetId);
        if (entry?.snapshot) {
          const imgLayer = [...entry.snapshot.layers]
            .reverse()
            .find((l): l is ImageLayer => l.kind === 'image');
          rawAdj = { ...DEFAULT_ADJUSTMENTS, ...(imgLayer?.adjustments ?? entry.snapshot.adjustments) };
          lut = imgLayer?.activeLut ? { ...imgLayer.activeLut } : null;
          sourceTitle = entry.title;
        } else {
          const stock = PHOTO_STARTER_LIBRARY.find((s) => s.id === targetId);
          sourceTitle = stock?.title ?? 'Photo';
        }
      }

      const filteredAdj = filterAdjustmentsByMask(rawAdj, mask);
      setCopiedEdits({
        adjustments: filteredAdj,
        activeLut: mask.preset ? lut : null,
        cropAspect: mask.crop ? cropAspect : undefined,
        mask: { ...mask },
        sourceTitle,
      });
      showToast(`Copied settings from "${sourceTitle}".`);
    },
    [
      activePhotoId,
      targetImageLayer,
      projectName,
      projectPhotos,
      cropAspect,
      filterAdjustmentsByMask,
      showToast,
    ],
  );

  const handleSyncEditsToPhotos = useCallback(
    (targetIds: string[], editsOverride?: CopiedPhotoEdits | null) => {
      const edits = editsOverride ?? copiedEdits;
      if (!edits) {
        showToast('Copy settings from a photo first.');
        return;
      }
      const uniqueIds = Array.from(new Set(targetIds.filter(Boolean)));
      if (uniqueIds.length === 0) return;

      const includesActive = uniqueIds.includes(activePhotoId);
      if (includesActive) {
        setShowBefore(false);
        commitDocChange((prev) => {
          const updated = applyEditsToSnapshot(
            extractSnapshot(prev),
            edits.adjustments,
            edits.activeLut,
            edits.mask,
          );
          return { ...prev, ...updated };
        });
      }

      const nonActiveIds = uniqueIds.filter((id) => id !== activePhotoId);
      if (nonActiveIds.length > 0) {
        const nonActiveSet = new Set(nonActiveIds);
        setProjectPhotos((prev) => {
          const existingIds = new Set(prev.map((p) => p.id));
          const updatedList = prev.map((p) => {
            if (!nonActiveSet.has(p.id)) return p;
            if (p.snapshot) {
              const updatedSnap = applyEditsToSnapshot(
                p.snapshot,
                edits.adjustments,
                edits.activeLut,
                edits.mask,
              );
              return { ...p, snapshot: updatedSnap, edited: isSnapshotEdited(updatedSnap) };
            }
            if (p.sourceFile) {
              pendingSyncedEditsRef.current.set(p.id, edits);
              return { ...p, edited: true };
            }
            return p;
          });

          const addedStock: FilmstripPhotoItem[] = [];
          for (const targetId of nonActiveIds) {
            if (existingIds.has(targetId)) continue;
            const stock = PHOTO_STARTER_LIBRARY.find((s) => s.id === targetId);
            if (!stock) continue;
            const baseSnap = buildStockPhotoSnapshot(stock);
            const updatedSnap = applyEditsToSnapshot(
              baseSnap,
              edits.adjustments,
              edits.activeLut,
              edits.mask,
            );
            addedStock.push({
              id: stock.id,
              title: stock.title,
              source: 'stock',
              thumbUrl: stock.thumbUrl,
              fullUrl: stock.fullUrl,
              width: stock.width,
              height: stock.height,
              stockId: stock.id,
              snapshot: updatedSnap,
              edited: isSnapshotEdited(updatedSnap),
            });
          }

          return addedStock.length > 0 ? [...updatedList, ...addedStock] : updatedList;
        });
      }

      showToast(
        uniqueIds.length === 1
          ? `Pasted settings from "${edits.sourceTitle}".`
          : `Synced settings to ${uniqueIds.length} photos.`,
      );
    },
    [copiedEdits, activePhotoId, commitDocChange, applyEditsToSnapshot, showToast],
  );

  const handlePasteEdits = useCallback(
    (photoId?: string) => {
      handleSyncEditsToPhotos([photoId ?? activePhotoId]);
    },
    [handleSyncEditsToPhotos, activePhotoId],
  );

  const handleSamplePointColor = useCallback(
    (r01: number, g01: number, b01: number) => {
      if (!targetImageLayer) return;
      const curPc = targetImageLayer.adjustments?.pointColor ?? DEFAULT_POINT_COLOR;
      commitDocChange((prev) => ({
        ...prev,
        layers: prev.layers.map((l) => {
          if (l.id !== targetImageLayer.id || l.kind !== 'image') return l;
          return {
            ...l,
            adjustments: {
              ...DEFAULT_ADJUSTMENTS,
              ...(l.adjustments ?? {}),
              pointColor: {
                ...curPc,
                enabled: true,
                targetRgb: [r01, g01, b01],
              },
            },
          };
        }),
      }));
      setActiveTool('select');
      showToast('Point Color target sampled.');
    },
    [targetImageLayer, commitDocChange, showToast],
  );

  const advanceToNextPhoto = useCallback(() => {
    const order = visiblePhotoIdsRef.current;
    if (order.length <= 1) return;
    const idx = order.indexOf(activePhotoId);
    const nextId = idx >= 0 && idx + 1 < order.length ? order[idx + 1] : order[0];
    if (!nextId || nextId === activePhotoId) return;
    const inProject = projectPhotosRef.current.some((p) => p.id === nextId);
    if (inProject) {
      handleSelectProjectPhoto(nextId);
      return;
    }
    const stock = PHOTO_STARTER_LIBRARY.find((s) => s.id === nextId);
    if (stock) {
      handleOpenStockAsBase(stock);
    }
  }, [activePhotoId, handleSelectProjectPhoto, handleOpenStockAsBase]);

  const handleSyncAllEdits = useCallback(() => {
    const sourceAdj: Partial<ColorAdjustments> = targetImageLayer
      ? { ...DEFAULT_ADJUSTMENTS, ...(targetImageLayer.adjustments ?? {}) }
      : { ...stateRef.current.adjustments };
    const sourceLut: ActiveLutState | null = targetImageLayer?.activeLut
      ? { ...targetImageLayer.activeLut }
      : null;

    let count = 0;
    setProjectPhotos((prev) =>
      prev.map((p) => {
        if (p.id === activePhotoId || !p.snapshot) return p;
        count += 1;
        const updatedSnap = applyEditsToSnapshot(p.snapshot, sourceAdj, sourceLut);
        return { ...p, snapshot: updatedSnap, edited: isSnapshotEdited(updatedSnap) };
      }),
    );
    showToast(`Synced active edits across ${Math.max(1, count)} project photo${count === 1 ? '' : 's'}.`);
  }, [targetImageLayer, activePhotoId, applyEditsToSnapshot, showToast]);

  const handleRemoveFilmstripPhoto = useCallback(
    (id: string) => {
      setProjectPhotos((prev) => {
        if (prev.length <= 1) return prev;
        const remaining = prev.filter((p) => p.id !== id);
        if (id === activePhotoId && remaining.length > 0) {
          const fallback = remaining[0];
          if (fallback.snapshot) {
            window.requestAnimationFrame(() =>
              activateSnapshot(fallback.snapshot!, fallback.id, fallback.title),
            );
          }
        }
        return remaining;
      });
      showToast('Removed photo from filmstrip.');
    },
    [activePhotoId, activateSnapshot, showToast],
  );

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
  // Templates, Adjustments, LUTs, JSON Save/Load, Export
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
        border: { ...DEFAULT_DOCUMENT_BORDER },
        layers,
        selectedLayerId: layers[layers.length - 1]?.id ?? null,
        adjustments: {
          ...DEFAULT_ADJUSTMENTS,
          ...(tpl.adjustments ?? {}),
        },
        activePresetId: null,
      }));
      setNewProjectModalOpen(false);
      setTopNavMode('edit');
      window.requestAnimationFrame(() =>
        stageRef.current?.fitToScreen(tpl.docWidth, tpl.docHeight),
      );
      showToast(`Applied "${tpl.name}" template.`);
    },
    [commitDocChange, showToast],
  );

  const handleChangeAdjustment = useCallback(
    <K extends keyof ColorAdjustments>(key: K, value: ColorAdjustments[K]) => {
      if (!targetImageLayer) return;
      const targetId = targetImageLayer.id;
      setProjectState((prev) => ({
        ...prev,
        layers: prev.layers.map((l) => {
          if (l.id !== targetId || l.kind !== 'image') return l;
          const nextAdj: Partial<ColorAdjustments> = {
            ...(l.adjustments ?? {}),
            [key]: value,
          };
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

  const handlePatchAdjustments = useCallback(
    (patch: Partial<ColorAdjustments>) => {
      if (!targetImageLayer) return;
      const targetId = targetImageLayer.id;
      setProjectState((prev) => ({
        ...prev,
        layers: prev.layers.map((l) => {
          if (l.id !== targetId || l.kind !== 'image') return l;
          return {
            ...l,
            adjustments: { ...(l.adjustments ?? {}), ...patch },
          };
        }),
      }));
    },
    [targetImageLayer, setProjectState],
  );

  const handleSampleWhiteBalance = useCallback(
    (r: number, g: number, b: number) => {
      const wb = computeWhiteBalanceFromSampleRgb(r, g, b);
      beginInteraction();
      handlePatchAdjustments({
        whiteBalance: 'custom',
        temperature: wb.temperature,
        tint: wb.tint,
      });
      commitInteraction();
      setActiveTool('select');
      showToast(`White Balance sampled (Temp ${wb.temperature >= 0 ? '+' : ''}${wb.temperature}, Tint ${wb.tint >= 0 ? '+' : ''}${wb.tint}).`);
    },
    [beginInteraction, handlePatchAdjustments, commitInteraction, showToast],
  );

  // ============================================================
  // Non-Destructive Local Masking Handlers (Radial, Linear, Sky, Subject, Brush, etc.)
  // ============================================================

  const baseImageLayerId = useMemo<string | null>(() => {
    const primary = state.layers.find(
      (l) => l.kind === 'image' && l.name !== 'Backdrop' && !l.skyConfig,
    );
    if (primary) return primary.id;
    const firstImg = state.layers.find((l) => l.kind === 'image');
    return firstImg?.id ?? null;
  }, [state.layers]);

  const explicitlySelectedMask = useMemo<PhotoLocalMask | null>(() => {
    if (!selectedMaskId) return null;
    const masks = targetImageLayer?.localMasks;
    if (!masks || masks.length === 0) return null;
    return masks.find((m) => m.id === selectedMaskId) ?? null;
  }, [targetImageLayer?.localMasks, selectedMaskId]);

  const activeLocalMask = useMemo<PhotoLocalMask | null>(() => {
    const masks = targetImageLayer?.localMasks;
    if (!masks || masks.length === 0) return null;
    if (selectedMaskId) {
      const found = masks.find((m) => m.id === selectedMaskId);
      if (found) return found;
    }
    return masks[0] ?? null;
  }, [targetImageLayer?.localMasks, selectedMaskId]);

  const [partMaskStatus, setPartMaskStatus] = useState<string | null>(null);
  const [colorSampleMode, setColorSampleMode] = useState<'add' | 'subtract'>('add');
  const [maskOverlayStyle, setMaskOverlayStyle] = useState<'rubylith' | 'bw'>('rubylith');
  const subjectMatteCacheRef = useRef<{ photoKey: string; maskDataUrl: string } | null>(null);
  const pendingObjectMaskLayerRef = useRef<string | null>(null);
  const rangeRecomputeSeqRef = useRef(0);

  const recomputeRangeMask = useCallback(
    async (layerId: string, src: string, mask: PhotoLocalMask) => {
      const seq = ++rangeRecomputeSeqRef.current;
      try {
        const [mod, img] = await Promise.all([
          import('../features/photo/colorRangeMask'),
          loadHtmlImage(src),
        ]);
        if (seq !== rangeRecomputeSeqRef.current) return;
        const result =
          mask.kind === 'color'
            ? mod.computeColorRangeAlphaGrid(img, {
                samples: mask.colorSamples ?? [],
                fallbackRgb: mask.targetColor,
                refine: mask.colorRange,
                shadowInvariant: mask.shadowInvariant !== false,
                edgeRefine: mask.feather,
              })
            : mod.computeLuminanceRangeAlphaGrid(img, {
                lumaMin: mask.lumaMin,
                lumaMax: mask.lumaMax,
                smoothness: mask.feather,
                edgeRefine: mask.feather,
              });
        setProjectState((prev) => ({
          ...prev,
          layers: prev.layers.map((l) =>
            l.id === layerId && l.kind === 'image'
              ? {
                  ...l,
                  localMasks: (l.localMasks ?? []).map((m) =>
                    m.id === mask.id ? { ...m, alphaGrid: result.alphaGrid } : m,
                  ),
                }
              : l,
          ),
        }));
      } catch {
        // Non-fatal fallback: existing colorEngine weight still applies
      }
    },
    [setProjectState],
  );

  const handleSampleMaskRegion = useCallback(
    (u0: number, v0: number, u1?: number, v1?: number, isSubtract = false) => {
      if (!targetImageLayer || !explicitlySelectedMask) return;
      const layerId = targetImageLayer.id;
      const src = targetImageLayer.src;
      const mask = explicitlySelectedMask;
      if (mask.kind !== 'color' && mask.kind !== 'luminance') return;

      void Promise.all([
        import('../features/photo/colorRangeMask'),
        loadHtmlImage(src),
      ]).then(([mod, img]) => {
        if (mask.kind === 'color') {
          const sampled = mod.sampleLabRegionFromSource(img, u0, v0, u1, v1);
          const mode: 'add' | 'subtract' =
            isSubtract || colorSampleMode === 'subtract' ? 'subtract' : 'add';
          const existing = mask.colorSamples ?? [];
          const newSample = {
            id: `cs-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
            rgb: sampled.rgb,
            lab: sampled.lab,
            spread: sampled.spread,
            mode,
          };
          const posCount = existing.filter((s) => s.mode === 'add').length;
          let nextSamples = [...existing];
          if (mode === 'add' && posCount >= 5) {
            const firstPosIdx = nextSamples.findIndex((s) => s.mode === 'add');
            if (firstPosIdx >= 0) nextSamples.splice(firstPosIdx, 1);
          }
          nextSamples = [...nextSamples, newSample];
          const nextMask: PhotoLocalMask = {
            ...mask,
            targetColor: mode === 'add' ? sampled.rgb : mask.targetColor,
            colorSamples: nextSamples,
          };
          commitDocChange((prev) => ({
            ...prev,
            layers: prev.layers.map((l) =>
              l.id === layerId && l.kind === 'image'
                ? {
                    ...l,
                    localMasks: (l.localMasks ?? []).map((m) =>
                      m.id === mask.id ? nextMask : m,
                    ),
                  }
                : l,
            ),
          }));
          setShowMaskOverlay(true);
          void recomputeRangeMask(layerId, src, nextMask);
          showToast(
            mode === 'subtract'
              ? 'Excluded color sample from Color Range.'
              : `Sampled L*a*b* color (${nextSamples.filter((s) => s.mode === 'add').length}/5).`,
          );
        } else if (mask.kind === 'luminance') {
          const sampled = mod.sampleLuminanceFromSource(img, u0, v0);
          const nextMask: PhotoLocalMask = {
            ...mask,
            lumaMin: sampled.lumaMin,
            lumaMax: sampled.lumaMax,
          };
          commitDocChange((prev) => ({
            ...prev,
            layers: prev.layers.map((l) =>
              l.id === layerId && l.kind === 'image'
                ? {
                    ...l,
                    localMasks: (l.localMasks ?? []).map((m) =>
                      m.id === mask.id ? nextMask : m,
                    ),
                  }
                : l,
            ),
          }));
          setShowMaskOverlay(true);
          void recomputeRangeMask(layerId, src, nextMask);
          showToast(`Sampled Luminance L*=${sampled.luma} (${sampled.lumaMin}–${sampled.lumaMax}).`);
        }
      });
    },
    [
      targetImageLayer,
      explicitlySelectedMask,
      colorSampleMode,
      commitDocChange,
      recomputeRangeMask,
      showToast,
    ],
  );

  // Clear per-photo AI part-mask cache when switching photos & dispose MediaPipe models on unmount
  useEffect(() => {
    subjectMatteCacheRef.current = null;
    pendingObjectMaskLayerRef.current = null;
    setPartMaskStatus(null);
    void import('../features/photo/partMaskParser')
      .then((m) => m.clearPartMaskPhotoCache())
      .catch(() => {});
  }, [activePhotoId, targetImageLayer?.id]);

  useEffect(() => {
    return () => {
      void import('../features/photo/partMaskParser')
        .then((m) => m.disposePartMaskModels())
        .catch(() => {});
    };
  }, []);

  // When user clicked "Object" mask and then clicked an object with SlimSAM, convert it into an independent Object mask
  useEffect(() => {
    const targetId = pendingObjectMaskLayerRef.current;
    if (!targetId || !smartSelectMaskCanvas || smartSelectLayerId !== targetId) return;
    pendingObjectMaskLayerRef.current = null;
    void import('../features/photo/partMaskParser')
      .then(({ canvasMaskToAlphaGrid }) => {
        const alphaGrid = canvasMaskToAlphaGrid(smartSelectMaskCanvas, 192);
        const targetLayer = stateRef.current.layers.find(
          (l): l is ImageLayer => l.id === targetId && l.kind === 'image',
        );
        if (!targetLayer) return;
        const sameKindCount = (targetLayer.localMasks ?? []).filter((m) => m.kind === 'object').length;
        const mask = {
          ...createDefaultLocalMask('object', sameKindCount + 1),
          alphaGrid,
        };
        commitDocChange((prev) => ({
          ...prev,
          layers: prev.layers.map((l) =>
            l.id === targetId && l.kind === 'image'
              ? { ...l, localMasks: [...(l.localMasks ?? []), mask] }
              : l,
          ),
        }));
        setSelectedMaskId(mask.id);
        setShowMaskOverlay(true);
        setActiveTool('select');
        handleClearSmartSelect();
        setPartMaskStatus(null);
        showToast(`Created ${mask.name} mask.`);
      })
      .catch(() => {
        setPartMaskStatus('Object mask failed');
      });
  }, [smartSelectMaskCanvas, smartSelectLayerId, commitDocChange, handleClearSmartSelect, showToast]);

  const handleCreateLocalMask = useCallback(
    (kind: LocalMaskKind) => {
      if (!targetImageLayer) return;
      const targetId = targetImageLayer.id;
      const targetSrc = targetImageLayer.src;
      const photoKey = `${targetId}:${targetSrc.slice(0, 128)}:${targetImageLayer.naturalWidth}x${targetImageLayer.naturalHeight}`;
      const existing = targetImageLayer.localMasks ?? [];
      const sameKindCount = existing.filter((m) => m.kind === kind).length;

      // 1. People Parts -> Real MediaPipe ImageSegmenter (selfie_multiclass_256x256) + FaceLandmarker
      if (
        kind === 'face' ||
        kind === 'eyes' ||
        kind === 'skin-body' ||
        kind === 'hair' ||
        kind === 'clothes'
      ) {
        setPartMaskStatus(kind === 'eyes' ? 'Detecting Eyes...' : 'Loading Face/Body AI...');
        void Promise.all([
          import('../features/photo/partMaskParser'),
          loadHtmlImage(targetSrc),
        ])
          .then(async ([{ detectPeoplePartMask }, img]) => {
            const res = await detectPeoplePartMask(img, kind, photoKey, setPartMaskStatus);
            if (!res.alphaGrid) {
              const msg = res.notDetectedMessage ?? `No ${kind} detected in this photo`;
              setPartMaskStatus(msg);
              showToast(msg);
              return;
            }
            const mask = {
              ...createDefaultLocalMask(kind, sameKindCount + 1),
              alphaGrid: res.alphaGrid,
            };
            commitDocChange((prev) => ({
              ...prev,
              layers: prev.layers.map((l) =>
                l.id === targetId && l.kind === 'image'
                  ? { ...l, localMasks: [...(l.localMasks ?? []), mask] }
                  : l,
              ),
            }));
            setSelectedMaskId(mask.id);
            setShowMaskOverlay(true);
            setActiveTool('select');
            setPartMaskStatus(null);
            showToast(`Created ${mask.name} mask (${res.backend}).`);
          })
          .catch((err) => {
            const msg = err instanceof Error ? err.message : 'AI part detection failed';
            setPartMaskStatus(msg);
            showToast(msg);
          });
        return;
      }

      // 2. Subject & Background -> Real MODNet / BiRefNet-lite neural segmentation worker
      if (kind === 'subject' || kind === 'background') {
        setPartMaskStatus(
          kind === 'subject' ? 'Detecting Subject (AI)...' : 'Detecting Background (AI)...',
        );
        void (async () => {
          try {
            let maskDataUrl =
              subjectMatteCacheRef.current?.photoKey === photoKey
                ? subjectMatteCacheRef.current.maskDataUrl
                : null;
            if (!maskDataUrl) {
              const segRes = await segmentBackgroundOnnx(targetSrc, {
                onProgress: (p) => setPartMaskStatus(p.message),
              });
              maskDataUrl = segRes.maskDataUrl;
              subjectMatteCacheRef.current = { photoKey, maskDataUrl };
            }
            const [{ maskDataUrlToAlphaGrid }, guideImg] = await Promise.all([
              import('../features/photo/partMaskParser'),
              loadHtmlImage(targetSrc),
            ]);
            const { alphaGrid, coverage } = await maskDataUrlToAlphaGrid(
              maskDataUrl,
              256,
              kind === 'background',
              guideImg,
            );
            if (coverage < 0.001) {
              const msg =
                kind === 'subject'
                  ? 'No subject detected in this photo'
                  : 'No background detected in this photo';
              setPartMaskStatus(msg);
              showToast(msg);
              return;
            }
            const mask = {
              ...createDefaultLocalMask(kind, sameKindCount + 1),
              alphaGrid,
            };
            commitDocChange((prev) => ({
              ...prev,
              layers: prev.layers.map((l) =>
                l.id === targetId && l.kind === 'image'
                  ? { ...l, localMasks: [...(l.localMasks ?? []), mask] }
                  : l,
              ),
            }));
            setSelectedMaskId(mask.id);
            setShowMaskOverlay(true);
            setActiveTool('select');
            setPartMaskStatus(null);
            showToast(`Created ${mask.name} mask.`);
          } catch (err) {
            const msg = err instanceof Error ? err.message : 'Subject segmentation failed';
            setPartMaskStatus(msg);
            showToast(msg);
          }
        })();
        return;
      }

      // 3. Sky -> Real SegFormer-B0 sky segmentation worker + Guided Filter
      if (kind === 'sky') {
        setPartMaskStatus('Detecting Sky (AI)...');
        void (async () => {
          try {
            const skyRes = await segmentSkyOnnx(targetSrc, (p) => setPartMaskStatus(p.message));
            const [{ maskDataUrlToAlphaGrid }, guideImg] = await Promise.all([
              import('../features/photo/partMaskParser'),
              loadHtmlImage(targetSrc),
            ]);
            const { alphaGrid, coverage } = await maskDataUrlToAlphaGrid(
              skyRes.maskDataUrl,
              256,
              false,
              guideImg,
            );
            if (coverage < 0.002) {
              const msg = 'No sky detected in this photo';
              setPartMaskStatus(msg);
              showToast(msg);
              return;
            }
            const mask = {
              ...createDefaultLocalMask('sky', sameKindCount + 1),
              alphaGrid,
            };
            commitDocChange((prev) => ({
              ...prev,
              layers: prev.layers.map((l) =>
                l.id === targetId && l.kind === 'image'
                  ? { ...l, localMasks: [...(l.localMasks ?? []), mask] }
                  : l,
              ),
            }));
            setSelectedMaskId(mask.id);
            setShowMaskOverlay(true);
            setActiveTool('select');
            setPartMaskStatus(null);
            showToast(`Created ${mask.name} mask.`);
          } catch (err) {
            const msg = err instanceof Error ? err.message : 'Sky segmentation failed';
            setPartMaskStatus(msg);
            showToast(msg);
          }
        })();
        return;
      }

      // 4. Object -> SlimSAM Click-to-Select real mask
      if (kind === 'object') {
        if (smartSelectMaskCanvas && smartSelectLayerId === targetId) {
          void import('../features/photo/partMaskParser').then(({ canvasMaskToAlphaGrid }) => {
            const alphaGrid = canvasMaskToAlphaGrid(smartSelectMaskCanvas, 256);
            const mask = {
              ...createDefaultLocalMask('object', sameKindCount + 1),
              alphaGrid,
            };
            commitDocChange((prev) => ({
              ...prev,
              layers: prev.layers.map((l) =>
                l.id === targetId && l.kind === 'image'
                  ? { ...l, localMasks: [...(l.localMasks ?? []), mask] }
                  : l,
              ),
            }));
            setSelectedMaskId(mask.id);
            setShowMaskOverlay(true);
            setActiveTool('select');
            handleClearSmartSelect();
            setPartMaskStatus(null);
            showToast(`Created ${mask.name} from selected object.`);
          });
        } else {
          pendingObjectMaskLayerRef.current = targetId;
          setActiveTool('spot-heal');
          setObjectRemovalMode('click');
          setObjectRemovalOp('add');
          setPartMaskStatus('Click any object on the photo to select...');
          showToast('Click any object on the photo to create an Object mask.');
        }
        return;
      }

      // 5. Manual & Perceptual Range masks (Brush, Linear, Radial, Luminance, Color)
      const mask = {
        ...createDefaultLocalMask(kind, sameKindCount + 1),
        ...(kind === 'color' ? { shadowInvariant: true, colorSamples: [] } : {}),
      };
      commitDocChange((prev) => ({
        ...prev,
        layers: prev.layers.map((l) =>
          l.id === targetId && l.kind === 'image'
            ? { ...l, localMasks: [...(l.localMasks ?? []), mask] }
            : l,
        ),
      }));
      setSelectedMaskId(mask.id);
      setShowMaskOverlay(true);
      if (kind === 'brush') {
        setActiveTool('mask-brush');
      } else if (kind === 'color' || kind === 'luminance') {
        setActiveTool('mask-color-picker');
        setColorSampleMode('add');
        void recomputeRangeMask(targetId, targetSrc, mask);
      } else if (activeTool === 'mask-brush' || activeTool === 'mask-color-picker') {
        setActiveTool('select');
      }
      showToast(
        kind === 'color'
          ? 'Click or drag a box on the photo to sample Color Range.'
          : kind === 'luminance'
            ? 'Click on the photo or drag Min/Max sliders for Luminance Range.'
            : `Created ${mask.name} mask.`,
      );
    },
    [
      targetImageLayer,
      commitDocChange,
      activeTool,
      showToast,
      smartSelectMaskCanvas,
      smartSelectLayerId,
      handleClearSmartSelect,
      recomputeRangeMask,
    ],
  );

  const handleUpdateLocalMask = useCallback(
    (maskId: string, patch: Partial<PhotoLocalMask>, recordHistory = false, layerId?: string) => {
      const targetId = layerId ?? targetImageLayer?.id;
      if (!targetId) return;
      let updatedMaskForRange: PhotoLocalMask | null = null;
      const targetLayer = stateRef.current.layers.find(
        (l): l is ImageLayer => l.id === targetId && l.kind === 'image',
      );
      if (targetLayer) {
        const existing = (targetLayer.localMasks ?? []).find((m) => m.id === maskId);
        if (
          existing &&
          (existing.kind === 'color' || existing.kind === 'luminance') &&
          (patch.colorRange !== undefined ||
            patch.colorSamples !== undefined ||
            patch.shadowInvariant !== undefined ||
            patch.lumaMin !== undefined ||
            patch.lumaMax !== undefined ||
            patch.feather !== undefined ||
            patch.targetColor !== undefined) &&
          patch.alphaGrid === undefined
        ) {
          updatedMaskForRange = { ...existing, ...patch };
        }
      }
      commitDocChange(
        (prev) => ({
          ...prev,
          layers: prev.layers.map((l) =>
            l.id === targetId && l.kind === 'image'
              ? {
                  ...l,
                  localMasks: (l.localMasks ?? []).map((m) =>
                    m.id === maskId ? { ...m, ...patch } : m,
                  ),
                }
              : l,
          ),
        }),
        recordHistory,
      );
      if (updatedMaskForRange && targetLayer) {
        void recomputeRangeMask(targetId, targetLayer.src, updatedMaskForRange);
      }
    },
    [targetImageLayer, commitDocChange, recomputeRangeMask],
  );

  const handleUpdateLocalMaskAdjustment = useCallback(
    <K extends keyof LocalMaskAdjustments>(
      maskId: string,
      key: K,
      value: LocalMaskAdjustments[K],
    ) => {
      if (!targetImageLayer) return;
      const targetId = targetImageLayer.id;
      setProjectState((prev) => ({
        ...prev,
        layers: prev.layers.map((l) =>
          l.id === targetId && l.kind === 'image'
            ? {
                ...l,
                localMasks: (l.localMasks ?? []).map((m) =>
                  m.id === maskId
                    ? { ...m, adjustments: { ...m.adjustments, [key]: value } }
                    : m,
                ),
              }
            : l,
        ),
      }));
    },
    [targetImageLayer, setProjectState],
  );

  const handleResetLocalMaskAdjustments = useCallback(
    (maskId: string) => {
      handleUpdateLocalMask(maskId, { adjustments: { ...DEFAULT_LOCAL_MASK_ADJUSTMENTS } }, true);
      showToast('Reset mask sliders.');
    },
    [handleUpdateLocalMask, showToast],
  );

  const handleDeleteLocalMask = useCallback(
    (maskId: string, layerId?: string) => {
      const targetId = layerId ?? targetImageLayer?.id;
      if (!targetId) return;
      commitDocChange((prev) => ({
        ...prev,
        layers: prev.layers.map((l) => {
          if (l.id !== targetId || l.kind !== 'image') return l;
          const next = (l.localMasks ?? []).filter((m) => m.id !== maskId);
          return { ...l, localMasks: next };
        }),
      }));
      setSelectedMaskId((cur) => (cur === maskId ? null : cur));
      if (activeTool === 'mask-brush' || activeTool === 'mask-color-picker') {
        setActiveTool('select');
      }
      showToast('Deleted mask.');
    },
    [targetImageLayer, commitDocChange, activeTool, showToast],
  );

  const handleReorderLocalMasks = useCallback(
    (layerId: string, fromIdx: number, toIdx: number) => {
      if (fromIdx === toIdx) return;
      commitDocChange((prev) => ({
        ...prev,
        layers: prev.layers.map((l) => {
          if (l.id !== layerId || l.kind !== 'image') return l;
          const list = [...(l.localMasks ?? [])];
          if (fromIdx < 0 || fromIdx >= list.length || toIdx < 0 || toIdx >= list.length) {
            return l;
          }
          const [moved] = list.splice(fromIdx, 1);
          list.splice(toIdx, 0, moved);
          return { ...l, localMasks: list };
        }),
      }));
    },
    [commitDocChange],
  );

  const handleMoveLocalMaskStep = useCallback(
    (layerId: string, maskId: string, delta: 1 | -1) => {
      commitDocChange((prev) => ({
        ...prev,
        layers: prev.layers.map((l) => {
          if (l.id !== layerId || l.kind !== 'image') return l;
          const list = [...(l.localMasks ?? [])];
          const idx = list.findIndex((m) => m.id === maskId);
          if (idx < 0) return l;
          const nextIdx = idx + delta;
          if (nextIdx < 0 || nextIdx >= list.length) return l;
          const [moved] = list.splice(idx, 1);
          list.splice(nextIdx, 0, moved);
          return { ...l, localMasks: list };
        }),
      }));
    },
    [commitDocChange],
  );

  const handleUpdateSkinSmooth = useCallback(
    (patch: Partial<SkinSmoothConfig>, recordHistory = false) => {
      if (!targetImageLayer) return;
      const targetId = targetImageLayer.id;
      commitDocChange(
        (prev) => ({
          ...prev,
          layers: prev.layers.map((l) => {
            if (l.id !== targetId || l.kind !== 'image') return l;
            const current: SkinSmoothConfig = {
              ...DEFAULT_SKIN_SMOOTH,
              ...(l.skinSmooth ?? {}),
            };
            return {
              ...l,
              skinSmooth: { ...current, ...patch },
            };
          }),
        }),
        recordHistory,
      );
    },
    [targetImageLayer, commitDocChange],
  );

  const handlePaintSkinSmoothDab = useCallback(
    (u: number, v: number, r: number) => {
      if (!targetImageLayer) return;
      const targetId = targetImageLayer.id;
      setProjectState((prev) => ({
        ...prev,
        layers: prev.layers.map((l) => {
          if (l.id !== targetId || l.kind !== 'image') return l;
          const current: SkinSmoothConfig = {
            ...DEFAULT_SKIN_SMOOTH,
            ...(l.skinSmooth ?? {}),
          };
          return {
            ...l,
            skinSmooth: {
              ...current,
              enabled: true,
              brushMode: true,
              brushStrokes: [...(current.brushStrokes ?? []).slice(-220), { x: u, y: v, r }],
            },
          };
        }),
      }));
    },
    [targetImageLayer, setProjectState],
  );

  const stageLayers = useMemo<PhotoLayer[]>(() => {
    if (!hoveredPreset || !targetImageLayer) {
      return state.layers;
    }
    const targetId = targetImageLayer.id;
    return state.layers.map((l) => {
      if (l.id !== targetId || l.kind !== 'image') return l;
      if (hoveredPreset.cubeLut) {
        return {
          ...l,
          adjustments: { ...DEFAULT_ADJUSTMENTS },
          activeLut: {
            id: hoveredPreset.id,
            name: hoveredPreset.name,
            intensity: 100,
            cubeLut: hoveredPreset.cubeLut,
          },
        };
      }
      return {
        ...l,
        adjustments: scalePhotoAdjustments(hoveredPreset.photoAdjustments, 100),
        activeLut: {
          id: hoveredPreset.id,
          name: hoveredPreset.name,
          intensity: 100,
          cubeLut: null,
        },
      };
    });
  }, [state.layers, hoveredPreset, isDesktopProLayout, leftTab, targetImageLayer]);

  const handlePaintMaskBrushDab = useCallback(
    (u: number, v: number, r: number) => {
      if (!targetImageLayer || !activeLocalMask || activeLocalMask.kind !== 'brush') return;
      const targetId = targetImageLayer.id;
      const maskId = activeLocalMask.id;
      setProjectState((prev) => ({
        ...prev,
        layers: prev.layers.map((l) => {
          if (l.id !== targetId || l.kind !== 'image') return l;
          return {
            ...l,
            localMasks: (l.localMasks ?? []).map((m) =>
              m.id === maskId
                ? {
                    ...m,
                    strokes: [...(m.strokes ?? []).slice(-180), { x: u, y: v, r }],
                  }
                : m,
            ),
          };
        }),
      }));
    },
    [targetImageLayer, activeLocalMask, setProjectState],
  );

  const handleSampleMaskColor = useCallback(
    (r01: number, g01: number, b01: number) => {
      if (!activeLocalMask || activeLocalMask.kind !== 'color') return;
      handleUpdateLocalMask(activeLocalMask.id, { targetColor: [r01, g01, b01] }, true);
      setActiveTool('select');
      showToast('Sampled target color for Color Range mask.');
    },
    [activeLocalMask, handleUpdateLocalMask, showToast],
  );

  // ============================================================
  // Library Ratings (1-5★), Pick/Reject Flags (P/X), Albums & Soft Delete
  // ============================================================

  const updatePhotoMeta = useCallback(
    (id: string, updater: (prev: PhotoMeta) => PhotoMeta) => {
      setPhotoMetaMap((prev) => {
        const cur: PhotoMeta = prev[id] ?? { rating: 0, flag: 'none' };
        const next = { ...prev, [id]: updater(cur) };
        try {
          window.localStorage.setItem(PHOTO_META_KEY, JSON.stringify(next));
        } catch {
          // ignore storage errors
        }
        return next;
      });
    },
    [],
  );

  const handleSetPhotoRating = useCallback(
    (id: string, rating: number) => {
      const clamped = Math.max(0, Math.min(5, Math.round(rating)));
      updatePhotoMeta(id, (cur) => ({ ...cur, rating: clamped }));
    },
    [updatePhotoMeta],
  );

  const handleSetPhotoFlag = useCallback(
    (id: string, flag: PhotoFlag) => {
      updatePhotoMeta(id, (cur) => ({ ...cur, flag }));
      if (flag === 'pick') showToast('Flagged as Pick (P).');
      else if (flag === 'reject') showToast('Flagged as Reject (X).');
    },
    [updatePhotoMeta, showToast],
  );

  const handleRestoreDeletedPhoto = useCallback(
    (id: string) => {
      updatePhotoMeta(id, (cur) => ({ ...cur, deleted: false }));
      showToast('Restored photo.');
    },
    [updatePhotoMeta, showToast],
  );

  const handleCreateAlbum = useCallback(
    (name: string) => {
      const id = createLayerId('album');
      setAlbums((prev) => {
        const next = [...prev, { id, name, photoIds: activePhotoId ? [activePhotoId] : [] }];
        try {
          window.localStorage.setItem(PHOTO_ALBUMS_KEY, JSON.stringify(next));
        } catch {
          // ignore storage errors
        }
        return next;
      });
      setActiveCollection(`album:${id}`);
      showToast(`Created album "${name}".`);
    },
    [activePhotoId, showToast],
  );

  const handleAddPhotoToAlbum = useCallback(
    (albumId: string, photoId: string) => {
      setAlbums((prev) => {
        const next = prev.map((a) =>
          a.id === albumId && !a.photoIds.includes(photoId)
            ? { ...a, photoIds: [...a.photoIds, photoId] }
            : a,
        );
        try {
          window.localStorage.setItem(PHOTO_ALBUMS_KEY, JSON.stringify(next));
        } catch {
          // ignore storage errors
        }
        return next;
      });
      showToast('Added photo to album.');
    },
    [showToast],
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
              adjustments: { ...DEFAULT_ADJUSTMENTS },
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
            activeLut: { ...l.activeLut, intensity },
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

  const handleSaveCustomPreset = useCallback(
    (input: { name: string; group?: string }) => {
      if (!targetImageLayer) return;
      const snapshot: ColorAdjustments = {
        ...DEFAULT_ADJUSTMENTS,
        ...(targetImageLayer.adjustments ?? {}),
      };
      const saved = saveCustomPreset({
        name: input.name,
        group: input.group,
        photoAdjustments: snapshot,
      });
      showToast(`Saved preset "${saved.name}".`);
    },
    [targetImageLayer, saveCustomPreset, showToast],
  );

  const handleRenameCustomPreset = useCallback(
    (id: string, nextName: string) => {
      const trimmed = nextName.trim();
      if (!trimmed) return;
      renameCustomPreset(id, trimmed);
      setProjectState((prev) => ({
        ...prev,
        layers: prev.layers.map((l) =>
          l.kind === 'image' && l.activeLut?.id === id
            ? { ...l, activeLut: { ...l.activeLut, name: trimmed } }
            : l,
        ),
      }));
      showToast(`Renamed preset to "${trimmed}".`);
    },
    [renameCustomPreset, setProjectState, showToast],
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
          ? { ...l, adjustments: { ...DEFAULT_ADJUSTMENTS }, activeLut: null, localMasks: [] }
          : l,
      ),
    }));
    setSelectedMaskId(null);
    showToast(`Reset adjustments & masks on ${targetImageLayer.name}.`);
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
        commitDocChange((prev) => ({ ...prev, ...snapshot }));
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

  const handleExportWithOptions = useCallback(
    async ({ mime, quality, scale }: { mime: ExportMime; quality: number; scale: 1 | 2 | 3 }) => {
      await ensureDocumentFontsLoaded(state.layers);

      // For single-photo high-megapixel documents (>2560px), export directly from the untouched
      // original full-resolution image source rather than the GPU-capped interactive preview proxy.
      let dataUrl: string | null = null;
      const visibleLayers = state.layers.filter((l) => l.visible);
      const hasBorder = Boolean(state.border && state.border.style !== 'none' && state.border.width > 0);
      if (
        visibleLayers.length === 1 &&
        visibleLayers[0].kind === 'image' &&
        !hasBorder &&
        Math.max(state.docWidth, state.docHeight) > 2560
      ) {
        const imgLayer = visibleLayers[0];
        const isUnrotatedFullFrame =
          Math.abs(imgLayer.rotation) < 0.01 &&
          Math.abs(imgLayer.x) < 1 &&
          Math.abs(imgLayer.y) < 1 &&
          Math.abs(imgLayer.width - state.docWidth) < 2 &&
          Math.abs(imgLayer.height - state.docHeight) < 2 &&
          !imgLayer.frameMask &&
          !imgLayer.mask?.enabled &&
          !imgLayer.skinSmooth?.enabled;
        if (isUnrotatedFullFrame) {
          try {
            const fullImg = await loadHtmlImage(imgLayer.src);
            const targetW = Math.round(state.docWidth * scale);
            const targetH = Math.round(state.docHeight * scale);
            const outCanvas = document.createElement('canvas');
            outCanvas.width = targetW;
            outCanvas.height = targetH;
            const outCtx = outCanvas.getContext('2d');
            if (outCtx) {
              if (mime === 'image/jpeg' && state.transparentBackground) {
                outCtx.fillStyle = '#ffffff';
                outCtx.fillRect(0, 0, targetW, targetH);
              }
              const mergedAdj = { ...DEFAULT_ADJUSTMENTS, ...state.adjustments, ...(imgLayer.adjustments ?? {}) };
              const needsGrade =
                !isNeutralAdjustments(mergedAdj) ||
                Boolean(imgLayer.activeLut?.cubeLut && imgLayer.activeLut.intensity > 0) ||
                hasActiveLocalMasks(imgLayer.localMasks);

              outCtx.save();
              if (imgLayer.flipX || imgLayer.flipY) {
                outCtx.translate(imgLayer.flipX ? targetW : 0, imgLayer.flipY ? targetH : 0);
                outCtx.scale(imgLayer.flipX ? -1 : 1, imgLayer.flipY ? -1 : 1);
              }
              if (needsGrade) {
                const { webgl2AdjustmentRenderer } = await import(
                  '../components/photo/webglAdjustments'
                );
                const graded = webgl2AdjustmentRenderer.process(
                  fullImg,
                  mergedAdj,
                  undefined,
                  imgLayer.activeLut,
                  imgLayer.localMasks,
                  { maxEdge: Math.max(targetW, targetH) },
                );
                outCtx.drawImage(graded, 0, 0, targetW, targetH);
              } else {
                outCtx.drawImage(fullImg, 0, 0, targetW, targetH);
              }
              outCtx.restore();
              const encoded = outCanvas.toDataURL(mime, quality);
              if (encoded && encoded.startsWith('data:image/')) {
                dataUrl = encoded;
              }
            }
            outCanvas.width = 0;
            outCanvas.height = 0;
          } catch {
            // Fall through to Konva stage export
          }
        }
      }

      if (!dataUrl) {
        dataUrl = stageRef.current?.exportImage({
          mime,
          quality,
          pixelRatio: scale,
        }) ?? null;
      }
      if (!dataUrl) {
        showToast('Could not export stage image.');
        return;
      }
      const ext = mime === 'image/jpeg' ? 'jpg' : mime === 'image/webp' ? 'webp' : 'png';
      downloadDataUrl(`${slugifyFilename(projectName)}.${ext}`, dataUrl);
      showToast(
        `Exported ${ext.toUpperCase()} (${state.docWidth * scale}×${state.docHeight * scale}px).`,
      );
    },
    [
      state.layers,
      state.border,
      state.transparentBackground,
      state.adjustments,
      state.docWidth,
      state.docHeight,
      projectName,
      showToast,
    ],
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
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && key === 'c') {
        e.preventDefault();
        handleCopyEdits();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && key === 'v') {
        e.preventDefault();
        handlePasteEdits();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && key === '0') {
        e.preventDefault();
        stageRef.current?.fitToScreen();
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (explicitlySelectedMask) {
          e.preventDefault();
          handleDeleteLocalMask(explicitlySelectedMask.id, targetImageLayer?.id);
          return;
        }
        if (selectedLayer && skyLayer && selectedLayer.id === skyLayer.id) {
          e.preventDefault();
          handleRemoveSkyLayer();
          return;
        }
        if (selectedLayer && selectedLayer.id === baseImageLayerId) {
          e.preventDefault();
          showToast('Base photo is protected. Select a mask or overlay to delete.');
          return;
        }
        if (selectedLayer && !selectedLayer.locked) {
          e.preventDefault();
          handleDeleteLayer(selectedLayer.id);
          return;
        }
      }
      if (e.key === 'Escape') {
        if (isFullScreen) {
          e.preventDefault();
          handleExitFullScreen();
          return;
        }
        if (cropRect) {
          setCropRect(null);
        } else if (activeTool !== 'select') {
          setActiveTool('select');
        } else {
          setProjectState((prev) => ({ ...prev, selectedLayerId: null }));
        }
        return;
      }
      if (key === 'o') {
        const maskTarget = explicitlySelectedMask ?? targetImageLayer?.localMasks?.[0] ?? null;
        if (maskTarget) {
          e.preventDefault();
          if (!explicitlySelectedMask) {
            setSelectedMaskId(maskTarget.id);
          }
          setShowMaskOverlay((v) => !v);
          return;
        }
      }
      if (key === 'f' && isDesktopProLayout) {
        e.preventDefault();
        handleToggleFullScreen();
        return;
      }
      if (key === 'h' && isDesktopProLayout) {
        e.preventDefault();
        handleNavigateHome();
        return;
      }
      if (e.key === '\\') {
        e.preventDefault();
        setPressHoldBefore(true);
        return;
      }
      const digitMatch = /^Digit([0-5])$/.exec(e.code);
      const starDigit = digitMatch
        ? Number(digitMatch[1])
        : ['0', '1', '2', '3', '4', '5'].includes(key)
          ? Number(key)
          : null;
      if (starDigit !== null && activePhotoId) {
        e.preventDefault();
        handleSetPhotoRating(activePhotoId, starDigit);
        if (e.shiftKey || autoAdvance) {
          advanceToNextPhoto();
        }
        return;
      }
      if (key === 'p' && activePhotoId) {
        e.preventDefault();
        handleSetPhotoFlag(activePhotoId, 'pick');
        if (e.shiftKey || autoAdvance) {
          advanceToNextPhoto();
        }
        return;
      }
      if (key === 'x' && activePhotoId) {
        e.preventDefault();
        handleSetPhotoFlag(activePhotoId, 'reject');
        if (e.shiftKey || autoAdvance) {
          advanceToNextPhoto();
        }
        return;
      }
      if (key === 'u' && activePhotoId) {
        e.preventDefault();
        handleSetPhotoFlag(activePhotoId, 'none');
        if (e.shiftKey) {
          advanceToNextPhoto();
        }
        return;
      }
      if (
        selectedLayer &&
        selectedLayer.kind !== 'adjustment' &&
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

    const onKeyUp = (e: KeyboardEvent) => {
      if (e.key === '\\') {
        setPressHoldBefore(false);
      }
    };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [
    selectedLayer,
    explicitlySelectedMask,
    targetImageLayer?.id,
    targetImageLayer?.localMasks,
    skyLayer,
    baseImageLayerId,
    cropRect,
    activeTool,
    activePhotoId,
    isFullScreen,
    isDesktopProLayout,
    autoAdvance,
    handleUndo,
    handleRedo,
    handleDuplicateLayer,
    handleDeleteLayer,
    handleDeleteLocalMask,
    handleRemoveSkyLayer,
    handleSaveJson,
    handleUpdateLayer,
    handleSetPhotoRating,
    handleSetPhotoFlag,
    handleCopyEdits,
    handlePasteEdits,
    advanceToNextPhoto,
    handleToggleFullScreen,
    handleExitFullScreen,
    handleNavigateHome,
    showToast,
    setProjectState,
  ]);

  const stageElement = (
    <KonvaStage
      ref={stageRef}
      docWidth={state.docWidth}
      docHeight={state.docHeight}
      backgroundColor={state.backgroundColor}
      transparentBackground={state.transparentBackground}
      backgroundGradient={state.backgroundGradient}
      border={state.border}
      layers={stageLayers}
      selectedLayerId={state.selectedLayerId}
      adjustments={state.adjustments}
      bypassAdjustments={showBefore || pressHoldBefore}
      theme={isDesktopProLayout ? 'dark' : state.theme}
      snapEnabled={state.snapEnabled}
      showGrid={state.showGrid}
      activeTool={activeTool}
      objectRemovalMode={objectRemovalMode}
      objectRemovalOp={objectRemovalOp}
      onChangeObjectRemovalOp={setObjectRemovalOp}
      smartSelectMaskCanvas={smartSelectMaskCanvas}
      smartSelectOverlayCanvas={smartSelectOverlayCanvas}
      smartSelectPoints={smartSelectPoints}
      smartSelectLayerId={smartSelectLayerId}
      smartSelectBusy={smartSelectBusy}
      onSmartSelectClick={(layerId, sourceCanvas, nx, ny, isNeg) =>
        void handleSmartSelectClick(layerId, sourceCanvas, nx, ny, isNeg)
      }
      onRefineSmartSelectMask={handleRefineSmartSelectMask}
      onClearSmartSelect={handleClearSmartSelect}
      onConfirmSmartSelectRemoval={() => void handleConfirmSmartSelectRemoval()}
      lensBlurPreview={lensBlurPreview}
      onPickLensFocusPoint={handlePickLensFocusPoint}
      depthRelight={depthRelight}
      depthRelightPreview={depthRelightPreview}
      onMoveRelightPin={(nx, ny) => handleUpdateDepthRelight({ lightX: nx, lightY: ny })}
      faceRestorePreview={faceRestorePreview}
      aiDenoisePreview={aiDenoisePreview}
      colorizePreview={colorizePreview}
      scratchRepairPreview={scratchRepairPreview}
      originalSrcByLayer={originalSrcByLayer}
      brushSettings={brushSettings}
      cloneSourcePickMode={cloneSourcePickMode}
      onCloneSourcePicked={() => {
        setCloneSourcePickMode(false);
        showToast('Clone Stamp source set. Paint on canvas to clone.');
      }}
      magicSelection={magicSelection}
      onMagicSelectionChange={setMagicSelection}
      cropRect={cropRect}
      cropAspect={cropAspect}
      onCropRectChange={setCropRect}
      onApplyCrop={handleApplyCrop}
      onCancelCrop={() => setCropRect(null)}
      expandPreview={
        expandActive && expandPadding && targetImageLayer
          ? { layerId: targetImageLayer.id, padding: expandPadding }
          : null
      }
      straightenPreviewDeg={straightenDeg}
      activeLocalMask={
        (
          isMobileLayout
            ? mobileActiveCategory === 'mask'
            : isDesktopProLayout
              ? showMaskOverlay && !maskSliderDragging
              : leftTab === 'masking'
        )
          ? explicitlySelectedMask
          : null
      }
      showMaskOverlay={showMaskOverlay && !maskSliderDragging}
      maskOverlayStyle={maskOverlayStyle}
      maskBrushRadius={maskBrushRadius}
      onUpdateLocalMask={handleUpdateLocalMask}
      onSampleWhiteBalance={handleSampleWhiteBalance}
      onSamplePointColor={handleSamplePointColor}
      onSampleMaskColor={handleSampleMaskColor}
      onSampleMaskRegion={handleSampleMaskRegion}
      onPaintMaskBrushDab={handlePaintMaskBrushDab}
      onPaintSkinSmoothDab={handlePaintSkinSmoothDab}
      onToggleSnap={() =>
        setProjectState((prev) => ({ ...prev, snapEnabled: !prev.snapEnabled }))
      }
      onToggleGrid={() =>
        setProjectState((prev) => ({ ...prev, showGrid: !prev.showGrid }))
      }
      onTogglePanTool={() =>
        setActiveTool((cur) => (cur === 'pan' ? 'select' : 'pan'))
      }
      onOpenResize={() => {
        setLeftTab('transform');
        setLeftCollapsed(false);
      }}
      onSelectLayer={(id) => {
        setSelectedMaskId(null);
        setProjectState((prev) => ({ ...prev, selectedLayerId: id }));
      }}
      onBeginInteraction={beginInteraction}
      onUpdateLayerLive={(id, patch) => handleUpdateLayer(id, patch, false)}
      onCommitInteraction={commitInteraction}
      onCommitLayerPatch={(id, patch) => handleUpdateLayer(id, patch, true)}
      onCommitRetouchImage={handleCommitRetouchImage}
      onCommitLayerMask={handleCommitLayerMask}
      onDropFiles={(files) => handleIncomingImportFiles(Array.from(files))}
      disableLocalDropOverlay
      onUploadImageClick={() => imageInputRef.current?.click()}
      onOpenStockPhotos={() => {
        setLeftTab('images');
        setLeftCollapsed(false);
      }}
      mobileMode={isMobileLayout}
      desktopProMode={isDesktopProLayout}
      onPressHoldBeforeChange={setPressHoldBefore}
      onViewportChange={setViewportMetrics}
    />
  );

  return (
    <div
      className={`photo-pro-shell photo-ws photo-v2-slate ${state.theme}`}
      onDragEnter={handleWorkspaceDragEnter}
      onDragOver={handleWorkspaceDragOver}
      onDragLeave={handleWorkspaceDragLeave}
      onDrop={handleWorkspaceDrop}
    >
      {/* Hidden File Inputs */}
      <input
        ref={imageInputRef}
        id="photo-upload-image-input"
        type="file"
        accept="image/png,image/jpeg,image/webp,image/avif,image/heic,image/heif,image/svg+xml,.png,.jpg,.jpeg,.webp,.avif,.heic,.heif,.svg,.dng,.cr3,.arw,.nef"
        multiple
        onChange={handleImageFileChange}
        style={{ display: 'none' }}
      />
      <input
        ref={filmstripInputRef}
        id="photo-filmstrip-upload-input"
        type="file"
        accept="image/png,image/jpeg,image/webp,image/avif,image/heic,image/heif,image/svg+xml,.png,.jpg,.jpeg,.webp,.avif,.heic,.heif,.svg,.dng,.cr3,.arw,.nef"
        multiple
        onChange={handleFilmstripFileChange}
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

      {isMobileLayout ? (
        <MobilePhotoWorkspace
          projectName={projectName}
          docWidth={state.docWidth}
          docHeight={state.docHeight}
          theme={state.theme}
          canUndo={past.length > 0}
          canRedo={future.length > 0}
          showBefore={showBefore}
          pressHoldBefore={pressHoldBefore}
          copiedEdits={copiedEdits}
          layers={state.layers}
          targetImageLayer={targetImageLayer}
          skyLayer={skyLayer}
          colorPresets={colorPresets}
          cropRect={cropRect}
          cropAspect={cropAspect}
          straightenDeg={straightenDeg}
          activeTool={activeTool}
          objectRemovalMode={objectRemovalMode}
          objectRemovalOp={objectRemovalOp}
          onChangeObjectRemovalOp={setObjectRemovalOp}
          onChangeObjectRemovalMode={handleChangeObjectRemovalMode}
          objectRemovalStatus={objectRemovalStatus}
          hasSmartSelectMask={Boolean(
            smartSelectMaskCanvas && smartSelectLayerId === targetImageLayer?.id,
          )}
          smartSelectBusy={smartSelectBusy}
          onClearSmartSelect={handleClearSmartSelect}
          onConfirmSmartSelectRemoval={() => void handleConfirmSmartSelectRemoval()}
          lensBlur={lensBlur}
          lensBlurStatus={lensBlurStatus}
          lensBlurBusy={lensBlurBusy}
          onToggleLensBlur={(enabled) => void handleToggleLensBlur(enabled)}
          onUpdateLensBlur={handleUpdateLensBlur}
          onApplyLensBlur={handleApplyLensBlur}
          onResetLensBlur={handleResetLensBlur}
          depthRelight={depthRelight}
          depthRelightStatus={depthRelightStatus}
          depthRelightBusy={depthRelightBusy}
          onToggleDepthRelight={(enabled) => void handleToggleDepthRelight(enabled)}
          onUpdateDepthRelight={handleUpdateDepthRelight}
          onApplyDepthRelight={handleApplyDepthRelight}
          onResetDepthRelight={handleResetDepthRelight}
          faceRestore={faceRestore}
          faceRestoreStatus={faceRestoreStatus}
          faceRestoreBusy={faceRestoreBusy}
          onToggleFaceRestore={(enabled) => void handleToggleFaceRestore(enabled)}
          onUpdateFaceRestore={handleUpdateFaceRestore}
          onApplyFaceRestore={() => void handleApplyFaceRestore()}
          onResetFaceRestore={handleResetFaceRestore}
          aiDenoise={aiDenoise}
          aiDenoiseStatus={aiDenoiseStatus}
          aiDenoiseBusy={aiDenoiseBusy}
          onToggleAiDenoise={(enabled) => void handleToggleAiDenoise(enabled)}
          onUpdateAiDenoise={handleUpdateAiDenoise}
          onApplyAiDenoise={() => void handleApplyAiDenoise()}
          onResetAiDenoise={handleResetAiDenoise}
          onCancelAiDenoise={handleCancelAiDenoise}
          upscaleScale={upscaleScale}
          upscaleStatus={upscaleStatus}
          upscaleBusy={upscaleBusy}
          onChangeUpscaleScale={setUpscaleScale}
          onRunUpscale={(scale) => void handleRunUpscale(scale)}
          onCancelUpscale={handleCancelUpscale}
          colorize={colorize}
          colorizeStatus={colorizeStatus}
          colorizeBusy={colorizeBusy}
          onToggleColorize={(enabled) => void handleToggleColorize(enabled)}
          onUpdateColorize={handleUpdateColorize}
          onApplyColorize={() => void handleApplyColorize()}
          onResetColorize={handleResetColorize}
          onCancelColorize={handleCancelColorize}
          scratchRepair={scratchRepair}
          scratchRepairStatus={scratchRepairStatus}
          scratchRepairBusy={scratchRepairBusy}
          onToggleScratchRepair={(enabled) => void handleToggleScratchRepair(enabled)}
          onUpdateScratchRepair={handleUpdateScratchRepair}
          onApplyScratchRepair={() => void handleApplyScratchRepair()}
          onResetScratchRepair={handleResetScratchRepair}
          onCancelScratchRepair={handleCancelScratchRepair}
          autoRestore={autoRestore}
          autoRestoreStatus={autoRestoreStatus}
          autoRestoreBusy={autoRestoreBusy}
          onUpdateAutoRestore={handleUpdateAutoRestore}
          onRunAutoRestore={() => void handleRunAutoRestore()}
          onCancelAutoRestore={handleCancelAutoRestore}
          brushSettings={brushSettings}
          cloneSourcePickMode={cloneSourcePickMode}
          bgRemovalStatus={bgRemovalStatus}
          skyReplaceStatus={skyReplaceStatus}
          selectedMaskId={activeLocalMask?.id ?? null}
          showMaskOverlay={showMaskOverlay}
          maskBrushRadius={maskBrushRadius}
          projectPhotos={projectPhotos}
          activePhotoId={activePhotoId}
          activeCategory={mobileActiveCategory}
          onChangeActiveCategory={setMobileActiveCategory}
          onBack={() => navigate('/')}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onToggleBefore={() => setShowBefore((v) => !v)}
          onToggleTheme={() =>
            setProjectState((prev) => ({
              ...prev,
              theme: prev.theme === 'dark' ? 'light' : 'dark',
            }))
          }
          onOpenExport={() => setExportModalOpen(true)}
          onImportImageClick={() => imageInputRef.current?.click()}
          onCopyEdits={() => handleCopyEdits()}
          onPasteEdits={() => handlePasteEdits()}
          onResetAll={handleResetAdjustments}
          onAutoFix={() => void handleAutoFix()}
          onBeginEdit={beginInteraction}
          onCommitEdit={commitInteraction}
          onChangeAdjustment={handleChangeAdjustment}
          onPatchAdjustments={handlePatchAdjustments}
          onApplyColorPreset={handleApplyColorPreset}
          onHoverColorPreset={setHoveredPreset}
          onChangeLutIntensity={handleChangeLutIntensity}
          onClearActiveLut={handleClearActiveLut}
          onImportCubeFile={(file) => void handleImportCubeFile(file)}
          onStartCrop={handleStartCrop}
          onChangeCropAspect={handleChangeCropAspect}
          onApplyCrop={handleApplyCrop}
          onCancelCrop={() => setCropRect(null)}
          expandActive={expandActive}
          expandPreset={expandPreset}
          expandPadding={expandPadding}
          expandStatus={expandStatus}
          expandBusy={expandBusy}
          onToggleExpand={handleToggleExpand}
          onSelectExpandPreset={handleSelectExpandPreset}
          onApplyExpand={() => void handleRunCanvasExpand(targetImageLayer?.id)}
          onCancelExpand={handleCancelExpand}
          autopilotReport={autopilotReport}
          autopilotBusy={autopilotBusy}
          autopilotLightApplied={autopilotLightApplied}
          onRunAutopilot={() => void handleRunAutopilot()}
          onApplyAutopilotLight={handleApplyAutopilotLight}
          onDismissAutopilot={handleDismissAutopilot}
          onRotate90={handleRotate90}
          onFlip={handleFlip}
          onChangeStraighten={setStraightenDeg}
          onApplyStraighten={handleApplyStraighten}
          onUpdateSkew={handleUpdateSkew}
          onSelectTool={(tool) => {
            setActiveTool(tool);
            if (tool !== 'magic-wand') setMagicSelection(null);
          }}
          onUpdateBrushSettings={(patch) =>
            setBrushSettings((prev) => ({ ...prev, ...patch }))
          }
          onRequestCloneSourcePick={() => setCloneSourcePickMode(true)}
          onUpdateSkinSmooth={handleUpdateSkinSmooth}
          onCreateMask={handleCreateLocalMask}
          onSelectMask={(id) => {
            setSelectedMaskId(id);
            const found = targetImageLayer?.localMasks?.find((m) => m.id === id);
            if (found?.kind === 'brush') setActiveTool('mask-brush');
            else if (activeTool === 'mask-brush' || activeTool === 'mask-color-picker') {
              setActiveTool('select');
            }
          }}
          onToggleMaskOverlay={() => setShowMaskOverlay((v) => !v)}
          onUpdateMask={handleUpdateLocalMask}
          onUpdateMaskAdjustment={handleUpdateLocalMaskAdjustment}
          onDeleteMask={handleDeleteLocalMask}
          onChangeMaskBrushRadius={setMaskBrushRadius}
          onRemoveBackground={() => void handleRemoveBackground()}
          onUpdateLayerMask={handleUpdateLayerMask}
          onRemoveLayerMask={handleRemoveLayerMask}
          onReplaceBackdrop={handleReplaceBackdrop}
          onReplaceSky={(preset) => void handleReplaceSky(preset)}
          onSelectSkyPreset={handleSelectSkyPreset}
          onUpdateSkyConfig={handleUpdateSkyConfig}
          onRemoveSkyLayer={handleRemoveSkyLayer}
          onSelectProjectPhoto={handleSelectProjectPhoto}
          onOpenStockAsBase={handleOpenStockAsBase}
        >
          {stageElement}
        </MobilePhotoWorkspace>
      ) : isDesktopProLayout ? (
        <DesktopPhotoWorkspace
          projectName={projectName}
          onChangeProjectName={setProjectName}
          saveStatus={saveStatus}
          docWidth={state.docWidth}
          docHeight={state.docHeight}
          canUndo={past.length > 0}
          canRedo={future.length > 0}
          showBefore={showBefore}
          pressHoldBefore={pressHoldBefore}
          isFullScreen={isFullScreen}
          onToggleFullScreen={handleToggleFullScreen}
          onExitFullScreen={handleExitFullScreen}
          onNavigateHome={handleNavigateHome}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onToggleBefore={() => setShowBefore((v) => !v)}
          viewportMetrics={viewportMetrics}
          onSetZoomPreset={(preset) => stageRef.current?.setZoomPreset(preset)}
          onSetStagePan={(x, y) => stageRef.current?.setPan(x, y)}
          snapEnabled={state.snapEnabled}
          showGrid={state.showGrid}
          onToggleSnap={() =>
            setProjectState((prev) => ({ ...prev, snapEnabled: !prev.snapEnabled }))
          }
          onToggleGrid={() =>
            setProjectState((prev) => ({ ...prev, showGrid: !prev.showGrid }))
          }
          layers={state.layers}
          selectedLayerId={state.selectedLayerId}
          targetImageLayer={targetImageLayer}
          originalImageSrc={originalImageSrc}
          skyLayer={skyLayer}
          transparentBackground={state.transparentBackground}
          backgroundColor={state.backgroundColor}
          backgroundGradient={state.backgroundGradient ?? DEFAULT_BACKGROUND_GRADIENT}
          onSelectLayer={(id) => {
            setSelectedMaskId(null);
            setProjectState((prev) => ({ ...prev, selectedLayerId: id }));
          }}
          onToggleLayerVisibility={(id) => {
            const target = state.layers.find((l) => l.id === id);
            if (target) handleUpdateLayer(id, { visible: !target.visible });
          }}
          onDeleteLayer={handleDeleteLayer}
          colorPresets={colorPresets}
          onBeginEdit={beginInteraction}
          onCommitEdit={commitInteraction}
          onChangeAdjustment={handleChangeAdjustment}
          onPatchAdjustments={handlePatchAdjustments}
          onAutoFix={() => void handleAutoFix()}
          onResetAdjustments={handleResetAdjustments}
          onApplyColorPreset={handleApplyColorPreset}
          onHoverColorPreset={setHoveredPreset}
          onChangeLutIntensity={handleChangeLutIntensity}
          onClearActiveLut={handleClearActiveLut}
          onImportCubeFile={(file) => void handleImportCubeFile(file)}
          onSaveCustomPreset={handleSaveCustomPreset}
          onRenameCustomPreset={handleRenameCustomPreset}
          onDeleteCustomPreset={(id) => {
            removeCustomPreset(id);
            if (targetImageLayer?.activeLut?.id === id) {
              handleClearActiveLut();
            }
          }}
          activeTool={activeTool}
          onSelectTool={(tool) => {
            setActiveTool(tool);
            if (tool !== 'magic-wand') setMagicSelection(null);
            if (tool !== 'spot-heal') handleClearSmartSelect();
          }}
          objectRemovalMode={objectRemovalMode}
          objectRemovalOp={objectRemovalOp}
          onChangeObjectRemovalOp={setObjectRemovalOp}
          onChangeObjectRemovalMode={handleChangeObjectRemovalMode}
          objectRemovalStatus={objectRemovalStatus}
          hasSmartSelectMask={Boolean(
            smartSelectMaskCanvas && smartSelectLayerId === targetImageLayer?.id,
          )}
          smartSelectBusy={smartSelectBusy}
          onClearSmartSelect={handleClearSmartSelect}
          onConfirmSmartSelectRemoval={() => void handleConfirmSmartSelectRemoval()}
          lensBlur={lensBlur}
          lensBlurStatus={lensBlurStatus}
          lensBlurBusy={lensBlurBusy}
          onToggleLensBlur={(enabled) => void handleToggleLensBlur(enabled)}
          onUpdateLensBlur={handleUpdateLensBlur}
          onApplyLensBlur={handleApplyLensBlur}
          onResetLensBlur={handleResetLensBlur}
          depthRelight={depthRelight}
          depthRelightStatus={depthRelightStatus}
          depthRelightBusy={depthRelightBusy}
          onToggleDepthRelight={(enabled) => void handleToggleDepthRelight(enabled)}
          onUpdateDepthRelight={handleUpdateDepthRelight}
          onApplyDepthRelight={handleApplyDepthRelight}
          onResetDepthRelight={handleResetDepthRelight}
          faceRestore={faceRestore}
          faceRestoreStatus={faceRestoreStatus}
          faceRestoreBusy={faceRestoreBusy}
          onToggleFaceRestore={(enabled) => void handleToggleFaceRestore(enabled)}
          onUpdateFaceRestore={handleUpdateFaceRestore}
          onApplyFaceRestore={() => void handleApplyFaceRestore()}
          onResetFaceRestore={handleResetFaceRestore}
          aiDenoise={aiDenoise}
          aiDenoiseStatus={aiDenoiseStatus}
          aiDenoiseBusy={aiDenoiseBusy}
          onToggleAiDenoise={(enabled) => void handleToggleAiDenoise(enabled)}
          onUpdateAiDenoise={handleUpdateAiDenoise}
          onApplyAiDenoise={() => void handleApplyAiDenoise()}
          onResetAiDenoise={handleResetAiDenoise}
          onCancelAiDenoise={handleCancelAiDenoise}
          upscaleScale={upscaleScale}
          upscaleStatus={upscaleStatus}
          upscaleBusy={upscaleBusy}
          onChangeUpscaleScale={setUpscaleScale}
          onRunUpscale={(scale) => void handleRunUpscale(scale)}
          onCancelUpscale={handleCancelUpscale}
          colorize={colorize}
          colorizeStatus={colorizeStatus}
          colorizeBusy={colorizeBusy}
          onToggleColorize={(enabled) => void handleToggleColorize(enabled)}
          onUpdateColorize={handleUpdateColorize}
          onApplyColorize={() => void handleApplyColorize()}
          onResetColorize={handleResetColorize}
          onCancelColorize={handleCancelColorize}
          scratchRepair={scratchRepair}
          scratchRepairStatus={scratchRepairStatus}
          scratchRepairBusy={scratchRepairBusy}
          onToggleScratchRepair={(enabled) => void handleToggleScratchRepair(enabled)}
          onUpdateScratchRepair={handleUpdateScratchRepair}
          onApplyScratchRepair={() => void handleApplyScratchRepair()}
          onResetScratchRepair={handleResetScratchRepair}
          onCancelScratchRepair={handleCancelScratchRepair}
          autoRestore={autoRestore}
          autoRestoreStatus={autoRestoreStatus}
          autoRestoreBusy={autoRestoreBusy}
          onUpdateAutoRestore={handleUpdateAutoRestore}
          onRunAutoRestore={() => void handleRunAutoRestore()}
          onCancelAutoRestore={handleCancelAutoRestore}
          brushSettings={brushSettings}
          onUpdateBrushSettings={(patch) =>
            setBrushSettings((prev) => ({ ...prev, ...patch }))
          }
          cropRect={cropRect}
          cropAspect={cropAspect}
          onStartCrop={handleStartCrop}
          onChangeCropAspect={handleChangeCropAspect}
          onApplyCrop={handleApplyCrop}
          onCancelCrop={() => setCropRect(null)}
          expandActive={expandActive}
          expandPreset={expandPreset}
          expandPadding={expandPadding}
          expandStatus={expandStatus}
          expandBusy={expandBusy}
          onToggleExpand={handleToggleExpand}
          onSelectExpandPreset={handleSelectExpandPreset}
          onApplyExpand={() => void handleRunCanvasExpand(targetImageLayer?.id)}
          onCancelExpand={handleCancelExpand}
          autopilotReport={autopilotReport}
          autopilotBusy={autopilotBusy}
          autopilotLightApplied={autopilotLightApplied}
          onRunAutopilot={() => void handleRunAutopilot()}
          onApplyAutopilotLight={handleApplyAutopilotLight}
          onDismissAutopilot={handleDismissAutopilot}
          onUpdateSkinSmooth={handleUpdateSkinSmooth}
          selectedMaskId={explicitlySelectedMask?.id ?? null}
          showMaskOverlay={showMaskOverlay}
          maskOverlayStyle={maskOverlayStyle}
          onChangeMaskOverlayStyle={setMaskOverlayStyle}
          colorSampleMode={colorSampleMode}
          onChangeColorSampleMode={setColorSampleMode}
          maskBrushRadius={maskBrushRadius}
          bgRemovalStatus={bgRemovalStatus}
          skyReplaceStatus={skyReplaceStatus}
          partMaskStatus={partMaskStatus}
          activeAiBackend={activeAiBackend}
          onSelectMask={(id, layerId) => {
            if (layerId) {
              setProjectState((prev) => ({ ...prev, selectedLayerId: layerId }));
            }
            setSelectedMaskId(id);
            const parentLayer = layerId
              ? state.layers.find((l): l is ImageLayer => l.id === layerId && l.kind === 'image')
              : targetImageLayer;
            const found = parentLayer?.localMasks?.find((m) => m.id === id);
            if (found?.kind === 'brush') setActiveTool('mask-brush');
            else if (activeTool === 'mask-brush' || activeTool === 'mask-color-picker') {
              setActiveTool('select');
            }
          }}
          onToggleMaskOverlay={() => setShowMaskOverlay((v) => !v)}
          onSetMaskOverlay={setShowMaskOverlay}
          onMaskSliderDragChange={setMaskSliderDragging}
          onCreateMask={handleCreateLocalMask}
          onUpdateMask={handleUpdateLocalMask}
          onUpdateMaskAdjustment={handleUpdateLocalMaskAdjustment}
          onResetMaskAdjustments={handleResetLocalMaskAdjustments}
          onDeleteMask={handleDeleteLocalMask}
          onMoveMaskStep={handleMoveLocalMaskStep}
          onChangeMaskBrushRadius={setMaskBrushRadius}
          onRemoveBackground={() => void handleRemoveBackground()}
          onReplaceSky={(preset) => void handleReplaceSky(preset)}
          onUpdateLayerMask={handleUpdateLayerMask}
          onRemoveLayerMask={handleRemoveLayerMask}
          onReplaceBackdrop={handleReplaceBackdrop}
          onSelectSkyPreset={handleSelectSkyPreset}
          onUploadCustomSky={handleUploadCustomSky}
          onPickR2SkyPhoto={handlePickR2SkyPhoto}
          onUpdateSkyConfig={handleUpdateSkyConfig}
          onRemoveSkyLayer={handleRemoveSkyLayer}
          libraryViewMode={libraryViewMode}
          onChangeLibraryViewMode={setLibraryViewMode}
          projectPhotos={projectPhotos}
          activePhotoId={activePhotoId}
          photoMetaMap={photoMetaMap}
          onSelectProjectPhoto={handleSelectProjectPhoto}
          onSelectStockPhoto={handleOpenStockAsBase}
          onSetPhotoRating={handleSetPhotoRating}
          onSetPhotoFlag={handleSetPhotoFlag}
          autoAdvance={autoAdvance}
          onToggleAutoAdvance={() => setAutoAdvance((v) => !v)}
          onVisiblePhotoIdsChange={(ids) => {
            visiblePhotoIdsRef.current = ids;
          }}
          hasCopiedEdits={Boolean(copiedEdits)}
          onCopySettings={(mask) => handleCopyEdits(activePhotoId, mask)}
          onPasteSettings={() => handlePasteEdits(activePhotoId)}
          onSyncSettingsToPhotos={(ids) => handleSyncEditsToPhotos(ids)}
          onAutoLevelHorizon={() => void handleAutoLevelHorizon()}
          onClearLocalCatalog={() => void handleClearLocalCatalog()}
          onImportImageClick={() => imageInputRef.current?.click()}
          onImportFilmstripClick={() => filmstripInputRef.current?.click()}
          filmstripOpenSignal={filmstripOpenSignal}
          importProgress={filmstripImportProgress}
          onOpenNewModal={() => setNewProjectModalOpen(true)}
          exportQuality={state.exportQuality}
          onChangeExportQuality={(q) =>
            setProjectState((prev) => ({ ...prev, exportQuality: q }))
          }
          onExportImage={(opts) => void handleExportWithOptions(opts)}
          onSaveJson={handleSaveJson}
          onLoadJsonClick={() => jsonInputRef.current?.click()}
          galleryElement={
            <LibraryGalleryStage
              viewMode={libraryViewMode === 'masonry' ? 'masonry' : 'grid'}
              activeCollection={activeCollection}
              projectPhotos={projectPhotos}
              activePhotoId={activePhotoId}
              photoMetaMap={photoMetaMap}
              albums={albums}
              onSelectPhoto={(entry) => {
                if (entry.projectItem) handleSelectProjectPhoto(entry.id);
                else if (entry.stockItem) handleOpenStockAsBase(entry.stockItem);
              }}
              onEditPhoto={(entry) => {
                if (entry.projectItem) handleSelectProjectPhoto(entry.id);
                else if (entry.stockItem) handleOpenStockAsBase(entry.stockItem);
                setLibraryViewMode('filmstrip');
              }}
              onRestoreDeletedPhoto={handleRestoreDeletedPhoto}
            />
          }
        >
          {stageElement}
        </DesktopPhotoWorkspace>
      ) : (
        <>
      {/* Clean, Non-Duplicated Top Header Bar */}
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
          <span className="photo-v2-save-pill">
            {saveStatus === 'saving' ? 'Saving…' : 'Saved'}
          </span>
        </div>

        {/* [ New | Library | Edit | Export / Share ] */}
        <nav className="photo-v2-mode-tabs" role="tablist" aria-label="Photo Modes">
          {(
            [
              { id: 'new', label: 'New' },
              { id: 'library', label: 'Library' },
              { id: 'edit', label: 'Edit' },
              { id: 'export', label: 'Export / Share' },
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
                  setNewProjectModalOpen(true);
                } else if (tab.id === 'library') {
                  setLeftTab('images');
                  setLeftCollapsed(false);
                } else if (tab.id === 'edit') {
                  setLeftCollapsed(false);
                } else if (tab.id === 'export') {
                  setExportModalOpen(true);
                }
              }}
            >
              {tab.label}
            </button>
          ))}
        </nav>

        {/* Single Undo, Single Redo, Single Import Image, Theme Toggle, Single Export */}
        <div className="photo-v2-top-right">
          <button
            id="photo-undo-btn"
            type="button"
            className="photo-v2-icon-btn"
            onClick={handleUndo}
            disabled={past.length === 0}
            title="Undo (Cmd/Ctrl+Z)"
            aria-label="Undo"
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
            aria-label="Redo"
          >
            <Redo2 size={14} />
          </button>
          <button
            id="photo-import-btn"
            type="button"
            className="photo-v2-action-btn"
            onClick={() => imageInputRef.current?.click()}
            title="Import image layer"
          >
            <Upload size={13} />
            <span>Import Image</span>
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
            aria-label="Toggle Light/Dark theme"
          >
            {state.theme === 'dark' ? <Sun size={14} /> : <Moon size={14} />}
          </button>
          <button
            id="photo-export-btn"
            type="button"
            className="photo-v2-export-btn"
            onClick={() => setExportModalOpen(true)}
            title="Export PNG, JPEG, or WebP"
          >
            <Download size={13} />
            <span>Export</span>
          </button>
        </div>
      </header>

      {/* 3-Pane Workspace: Left Rail + Center Konva Stage + Right Inspector */}
      <div className="photo-editor-body">
        <LeftRail
          activeTab={leftTab}
          collapsed={leftCollapsed}
          theme={state.theme}
          onSelectTab={(tab) => {
            setLeftTab(tab);
            setLeftCollapsed(false);
            if (tab === 'adjust' || tab === 'masking') {
              setLibraryViewMode('filmstrip');
            }
            if (
              tab !== 'retouch' &&
              tab !== 'masking' &&
              tab !== 'adjust' &&
              activeTool !== 'select' &&
              activeTool !== 'pan'
            ) {
              setActiveTool('select');
            }
          }}
          onToggleCollapsed={() => setLeftCollapsed((v) => !v)}
          docWidth={state.docWidth}
          docHeight={state.docHeight}
          border={state.border ?? DEFAULT_DOCUMENT_BORDER}
          onUpdateBorder={handleUpdateBorder}
          onAutoFix={() => void handleAutoFix()}
          cropRect={cropRect}
          cropAspect={cropAspect}
          onStartCrop={handleStartCrop}
          onChangeCropAspect={handleChangeCropAspect}
          onApplyCrop={handleApplyCrop}
          onCancelCrop={() => setCropRect(null)}
          onRotate90={handleRotate90}
          onFlip={handleFlip}
          straightenDeg={straightenDeg}
          onChangeStraighten={setStraightenDeg}
          onApplyStraighten={handleApplyStraighten}
          onResampleResize={handleResampleResize}
          onUpdateSkew={handleUpdateSkew}
          activeTool={activeTool}
          onSelectTool={(tool) => {
            setActiveTool(tool);
            if (tool !== 'magic-wand') setMagicSelection(null);
          }}
          brushSettings={brushSettings}
          onUpdateBrushSettings={(patch) =>
            setBrushSettings((prev) => ({ ...prev, ...patch }))
          }
          cloneSourcePickMode={cloneSourcePickMode}
          onRequestCloneSourcePick={() => setCloneSourcePickMode(true)}
          magicSelection={magicSelection}
          onDeleteMagicSelection={() => void handleDeleteMagicSelection()}
          onMaskMagicSelection={handleMaskMagicSelection}
          onClearMagicSelection={() => setMagicSelection(null)}
          bgRemovalStatus={bgRemovalStatus}
          skyReplaceStatus={skyReplaceStatus}
          activeAiBackend={activeAiBackend}
          skyLayer={skyLayer}
          transparentBackground={state.transparentBackground}
          backgroundColor={state.backgroundColor}
          backgroundGradient={state.backgroundGradient ?? DEFAULT_BACKGROUND_GRADIENT}
          onRemoveBackground={() => void handleRemoveBackground()}
          onReplaceSky={(preset) => void handleReplaceSky(preset)}
          onUpdateLayerMask={handleUpdateLayerMask}
          onRemoveLayerMask={handleRemoveLayerMask}
          onReplaceBackdrop={handleReplaceBackdrop}
          onSelectSkyPreset={handleSelectSkyPreset}
          onUploadCustomSky={handleUploadCustomSky}
          onPickR2SkyPhoto={handlePickR2SkyPhoto}
          onUpdateSkyConfig={handleUpdateSkyConfig}
          onRemoveSkyLayer={handleRemoveSkyLayer}
          onAddShape={handleAddShape}
          onApplyFrameMask={handleApplyFrameMask}
          onAddTextBox={handleAddTextBox}
          onAddStyledTextPreset={handleAddStyledTextPreset}
          targetImageLayer={targetImageLayer}
          colorPresets={colorPresets}
          showBefore={showBefore}
          onToggleBeforeAfter={() => setShowBefore((v) => !v)}
          onToggleWbPicker={() =>
            setActiveTool((cur) => (cur === 'wb-eyedropper' ? 'select' : 'wb-eyedropper'))
          }
          onBeginAdjustment={beginInteraction}
          onChangeAdjustment={handleChangeAdjustment}
          onPatchAdjustments={handlePatchAdjustments}
          onApplyColorPreset={handleApplyColorPreset}
          onHoverColorPreset={setHoveredPreset}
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
          onUpdateSkinSmooth={handleUpdateSkinSmooth}
          selectedMaskId={activeLocalMask?.id ?? null}
          showMaskOverlay={showMaskOverlay}
          maskBrushRadius={maskBrushRadius}
          onSelectMask={(id, layerId) => {
            if (layerId) {
              setProjectState((prev) => ({ ...prev, selectedLayerId: layerId }));
            }
            setSelectedMaskId(id);
            const parentLayer = layerId
              ? state.layers.find((l): l is ImageLayer => l.id === layerId && l.kind === 'image')
              : targetImageLayer;
            const found = parentLayer?.localMasks?.find((m) => m.id === id);
            if (found?.kind === 'brush') setActiveTool('mask-brush');
            else if (activeTool === 'mask-brush' || activeTool === 'mask-color-picker') {
              setActiveTool('select');
            }
          }}
          onToggleMaskOverlay={() => setShowMaskOverlay((v) => !v)}
          onCreateMask={handleCreateLocalMask}
          onUpdateMask={handleUpdateLocalMask}
          onUpdateMaskAdjustment={handleUpdateLocalMaskAdjustment}
          onResetMaskAdjustments={handleResetLocalMaskAdjustments}
          onDeleteMask={handleDeleteLocalMask}
          onReorderMasks={handleReorderLocalMasks}
          onMoveMaskStep={handleMoveLocalMaskStep}
          onChangeMaskBrushRadius={setMaskBrushRadius}
          onToggleMaskColorPick={() =>
            setActiveTool((cur) =>
              cur === 'mask-color-picker' ? 'select' : 'mask-color-picker',
            )
          }
          layers={state.layers}
          selectedLayerId={state.selectedLayerId}
          selectedLayer={selectedLayer}
          onUploadImageClick={() => imageInputRef.current?.click()}
          onAddAdjustmentLayer={handleAddAdjustmentLayer}
          onSelectLayer={(id) => {
            setProjectState((prev) => ({ ...prev, selectedLayerId: id }));
          }}
          onUpdateLayer={handleUpdateLayer}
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
          onToggleClippingMask={handleToggleClippingMask}
          onMergeDown={handleMergeDown}
          onFlattenLayers={() => void handleFlattenLayers()}
          importedPhotos={importedPhotos}
          favoriteIds={favoriteIds}
          activePhotoId={activePhotoId}
          photoMetaMap={photoMetaMap}
          albums={albums}
          activeCollection={activeCollection}
          libraryViewMode={libraryViewMode}
          onChangeCollection={setActiveCollection}
          onChangeLibraryViewMode={setLibraryViewMode}
          onCreateAlbum={handleCreateAlbum}
          onAddPhotoToAlbum={handleAddPhotoToAlbum}
          onRestoreDeletedPhoto={handleRestoreDeletedPhoto}
          onToggleFavorite={handleToggleFavorite}
          onOpenStockAsBase={(item) => {
            handleOpenStockAsBase(item);
            setLibraryViewMode('filmstrip');
          }}
          onAddStockAsLayer={handleAddStockAsLayer}
          onOpenImportedAsBase={(item) => {
            handleOpenImportedAsBase(item);
            setLibraryViewMode('filmstrip');
          }}
          onAddImportedAsLayer={handleAddImportedAsLayer}
        />

        {libraryViewMode !== 'filmstrip' ? (
          <LibraryGalleryStage
            viewMode={libraryViewMode}
            activeCollection={activeCollection}
            projectPhotos={projectPhotos}
            activePhotoId={activePhotoId}
            photoMetaMap={photoMetaMap}
            albums={albums}
            onSelectPhoto={(entry) => {
              if (entry.projectItem) handleSelectProjectPhoto(entry.id);
              else if (entry.stockItem) handleOpenStockAsBase(entry.stockItem);
            }}
            onEditPhoto={(entry) => {
              if (entry.projectItem) handleSelectProjectPhoto(entry.id);
              else if (entry.stockItem) handleOpenStockAsBase(entry.stockItem);
              setLibraryViewMode('filmstrip');
              setLeftTab('adjust');
            }}
            onRestoreDeletedPhoto={handleRestoreDeletedPhoto}
          />
        ) : (
          stageElement
        )}

        <PropertiesPanel
          collapsed={rightCollapsed}
          onToggleCollapsed={() => setRightCollapsed((v) => !v)}
          docWidth={state.docWidth}
          docHeight={state.docHeight}
          backgroundColor={state.backgroundColor}
          transparentBackground={state.transparentBackground}
          backgroundGradient={state.backgroundGradient}
          snapEnabled={state.snapEnabled}
          showGrid={state.showGrid}
          layers={state.layers}
          selectedLayer={selectedLayer}
          brandFonts={activeKit.fonts}
          onUpdateDocument={(patch) => {
            commitDocChange((prev) => ({ ...prev, ...patch }));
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
          onSelectLayer={(id) =>
            setProjectState((prev) => ({ ...prev, selectedLayerId: id }))
          }
          onUpdateLayer={handleUpdateLayer}
          onDuplicateLayer={handleDuplicateLayer}
          onDeleteLayer={handleDeleteLayer}
          onToggleLayerMask={handleToggleLayerMask}
          onRemoveLayerMask={handleRemoveLayerMask}
          onMoveZIndex={handleMoveZIndex}
          onReplaceImageClick={() => replaceImageInputRef.current?.click()}
          onStartCrop={handleStartCrop}
          onOpenAdjustTab={() => {
            setLeftTab('adjust');
            setLeftCollapsed(false);
          }}
        />
      </div>

      {/* Lightroom-style Bottom Photos Filmstrip & Action Bar */}
      <PhotoFilmstrip
        collapsed={filmstripCollapsed}
        onToggleCollapsed={handleToggleFilmstripCollapsed}
        filter={filmstripFilter}
        onChangeFilter={setFilmstripFilter}
        libraryViewMode={libraryViewMode}
        onChangeLibraryViewMode={setLibraryViewMode}
        projectPhotos={projectPhotos}
        activePhotoId={activePhotoId}
        favoriteIds={favoriteIds}
        photoMetaMap={photoMetaMap}
        copiedEdits={copiedEdits}
        showBefore={showBefore}
        onToggleBeforeAfter={() => setShowBefore((v) => !v)}
        onSetZoomPreset={(preset) => stageRef.current?.setZoomPreset(preset)}
        onSetPhotoRating={handleSetPhotoRating}
        onSetPhotoFlag={handleSetPhotoFlag}
        onSelectProjectPhoto={handleSelectProjectPhoto}
        onSelectStockPhoto={handleOpenStockAsBase}
        onImportPhotosClick={() => filmstripInputRef.current?.click()}
        onToggleFavorite={handleToggleFavorite}
        onCopyEdits={handleCopyEdits}
        onPasteEdits={handlePasteEdits}
        onSyncAllEdits={handleSyncAllEdits}
        onRemovePhoto={handleRemoveFilmstripPhoto}
      />
        </>
      )}

      {/* New Project / Templates Modal */}
      {newProjectModalOpen && (
        <div
          className="photo-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="New Photo Project"
          onClick={() => {
            setNewProjectModalOpen(false);
            setTopNavMode('edit');
          }}
        >
          <div className="photo-modal-card wide" onClick={(e) => e.stopPropagation()}>
            <div className="photo-modal-header">
              <h3>New Photo Document &amp; Templates</h3>
              <button
                type="button"
                className="photo-icon-mini"
                onClick={() => {
                  setNewProjectModalOpen(false);
                  setTopNavMode('edit');
                }}
                aria-label="Close"
              >
                <X size={15} />
              </button>
            </div>
            <div className="photo-modal-body">
              <div className="photo-template-grid modal-grid">
                {PHOTO_TEMPLATES.map((tpl) => (
                  <button
                    key={tpl.id}
                    id={`photo-template-${tpl.id}`}
                    type="button"
                    className="photo-template-card"
                    onClick={() => handleApplyTemplate(tpl)}
                  >
                    <div
                      className="photo-template-thumb"
                      style={{
                        background: `linear-gradient(135deg, ${tpl.swatch[0]} 0%, ${tpl.swatch[1]} 55%, ${tpl.swatch[2]} 100%)`,
                      }}
                    >
                      <span className="photo-template-dim mono">
                        {tpl.docWidth}×{tpl.docHeight}
                      </span>
                    </div>
                    <div className="photo-template-meta">
                      <strong>{tpl.name}</strong>
                      <span>{tpl.description}</span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Primary Export Modal (PNG/JPEG/WebP, Quality, 1x/2x/3x Scale, Project JSON) */}
      <PhotoExportModal
        open={exportModalOpen}
        docWidth={state.docWidth}
        docHeight={state.docHeight}
        exportQuality={state.exportQuality}
        onClose={() => {
          setExportModalOpen(false);
          setTopNavMode('edit');
        }}
        onChangeQuality={(q) => setProjectState((prev) => ({ ...prev, exportQuality: q }))}
        onExport={(opts) => void handleExportWithOptions(opts)}
        onSaveJson={handleSaveJson}
        onLoadJsonClick={() => jsonInputRef.current?.click()}
      />

      <LazyStockPhotoPicker
        variant="drawer"
        open={stockPickerOpen}
        onClose={() => {
          setStockPickerOpen(false);
          setTopNavMode('edit');
        }}
        onSelectPhoto={handleSelectStockPhoto}
        title="Stock Photo Library"
        subtitle="Open on Photo stage for WebGL2 LUTs, adjustments & Remove BG"
      />

      {isDragOverlayVisible && (
        <div
          className="dp-fullwindow-drop-overlay"
          data-testid="photo-drop-overlay"
          role="region"
          aria-label="Drop photos or folders to import"
        >
          <div className="dp-fullwindow-drop-frame">
            <div className="dp-fullwindow-drop-icon">
              <Upload size={26} />
            </div>
            <strong>Drop photos or folders to import</strong>
            <span>JPG · PNG · WebP · HEIC / AVIF</span>
          </div>
        </div>
      )}

      {pendingImportFiles && pendingImportFiles.length > 0 && (
        <PhotoImportModal
          files={pendingImportFiles}
          existingDuplicateKeys={existingDuplicateKeys}
          skipReviewNextTime={skipImportReview}
          onChangeSkipReviewNextTime={handleChangeSkipImportReview}
          onCancel={() => setPendingImportFiles(null)}
          onConfirm={(selectedFiles, mode, pregeneratedThumbs) => {
            setPendingImportFiles(null);
            void commitBatchImport(selectedFiles, mode, pregeneratedThumbs);
          }}
        />
      )}

      {filmstripImportProgress && (
        <div
          className="dp-import-progress-toast"
          data-testid="photo-import-progress"
          role="status"
          aria-live="polite"
        >
          <div className="dp-import-progress-head">
            <span>Loading thumbnails...</span>
            <span className="mono">
              {filmstripImportProgress.done} / {filmstripImportProgress.total}
            </span>
          </div>
          <div className="dp-import-progress-track">
            <div
              className="dp-import-progress-fill"
              style={{
                width: `${Math.round(
                  (filmstripImportProgress.done /
                    Math.max(1, filmstripImportProgress.total)) *
                    100,
                )}%`,
              }}
            />
          </div>
        </div>
      )}

      {toast && (
        <div className="photo-toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}
