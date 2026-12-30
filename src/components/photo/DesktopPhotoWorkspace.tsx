import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
  type WheelEvent,
} from 'react';
import {
  AlignJustify,
  ArrowDown,
  ArrowUp,
  Brush,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Circle,
  CloudSun,
  Columns2,
  Crop,
  Download,
  Eraser,
  Eye,
  EyeOff,
  FolderOpen,
  Grid3x3,
  Hand,
  Home,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Magnet,
  Maximize2,
  Minimize2,
  MousePointer2,
  MousePointerClick,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  Pipette,
  Plus,
  Redo2,
  RotateCcw,
  Save,
  Search,
  Settings,
  Sliders,
  Sparkles,
  SplitSquareHorizontal,
  Square,
  Star,
  Trash2,
  Undo2,
  Upload,
  User,
  Wand2,
  X,
} from 'lucide-react';
import { GleedwaveEmblem } from '../GleedwaveBrand';
import type {
  CanvasExpandPadding,
  CanvasExpandPreset,
} from '../../features/photo/canvasExpand';
import type { AutopilotReport } from '../../features/photo/photoAutopilot';
import {
  scalePhotoAdjustments,
  type SharedColorPreset,
} from '../../lib/colorPresets';
import {
  PHOTO_STARTER_LIBRARY,
  type PhotoLibraryItem,
} from '../../photo/photoLibrary';
import type { SkyPreset } from '../../utils/photoAiSegmentation';
import {
  computeAutoWhiteBalanceFromSource,
  computeHistogramFromSource,
} from './colorEngine';
import { getColorGradingProcessor, loadHtmlImage } from './renderPipeline';
import { LiveHistogram, ToneCurveEditor } from './ToneCurveEditor';
import { ColorGradingWheels } from './ColorGradingWheels';
import { AiMaskSkyControls } from './AiMaskSkyControls';
import type { KonvaViewportMetrics } from './KonvaStage';
import {
  createDefaultHslMixer,
  DEFAULT_ADJUSTMENTS,
  DEFAULT_SKIN_SMOOTH,
  hasActiveLocalMasks,
  HSL_CHANNELS,
  isNeutralAdjustments,
  WHITE_BALANCE_PRESETS,
  type BackgroundGradientConfig,
  type ColorAdjustments,
  type CropAspectPreset,
  type CropRect,
  type ExportMime,
  type FilmstripPhotoItem,
  type HistogramData,
  type HslChannel,
  type ImageLayer,
  type LayerMaskData,
  type LibraryViewMode,
  type LocalMaskAdjustments,
  type LocalMaskKind,
  DEFAULT_LENS_BLUR,
  type LensBlurState,
  type ObjectRemovalMode,
  type PhotoLayer,
  type PhotoLocalMask,
  type PhotoMeta,
  type RetouchBrushSettings,
  type RetouchTool,
  type SkinSmoothConfig,
  type SkyLayerConfig,
  type ToneCurveData,
  type WhiteBalancePreset,
} from './types';

export type DesktopTopMode = 'library' | 'enhance' | 'color' | 'export';
export type DesktopInspectorTab = 'enhance' | 'color' | 'masks' | 'export';
export type DesktopCompareMode = 'single' | 'split' | 'side-by-side';

export interface DesktopPhotoWorkspaceProps {
  projectName: string;
  onChangeProjectName: (name: string) => void;
  saveStatus: 'idle' | 'saving' | 'saved' | 'error';
  docWidth: number;
  docHeight: number;
  canUndo: boolean;
  canRedo: boolean;
  showBefore: boolean;
  pressHoldBefore: boolean;
  isFullScreen: boolean;
  onToggleFullScreen: () => void;
  onExitFullScreen: () => void;
  onNavigateHome: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onToggleBefore: () => void;

  // Viewport & Zoom
  viewportMetrics: KonvaViewportMetrics | null;
  onSetZoomPreset: (preset: 'fit' | 'fill' | number) => void;
  onSetStagePan: (x: number, y: number) => void;
  snapEnabled: boolean;
  showGrid: boolean;
  onToggleSnap: () => void;
  onToggleGrid: () => void;

  // Document & Layers
  layers: PhotoLayer[];
  selectedLayerId: string | null;
  targetImageLayer: ImageLayer | null;
  skyLayer: ImageLayer | null;
  transparentBackground: boolean;
  backgroundColor: string;
  backgroundGradient: BackgroundGradientConfig;
  onSelectLayer: (id: string) => void;
  onToggleLayerVisibility: (id: string) => void;
  onDeleteLayer: (id: string) => void;

  // Adjustments & Presets
  colorPresets: SharedColorPreset[];
  onBeginEdit: () => void;
  onChangeAdjustment: <K extends keyof ColorAdjustments>(
    key: K,
    value: ColorAdjustments[K],
  ) => void;
  onPatchAdjustments: (patch: Partial<ColorAdjustments>) => void;
  onAutoFix: () => void;
  onResetAdjustments: () => void;
  onApplyColorPreset: (preset: SharedColorPreset) => void;
  onHoverColorPreset: (preset: SharedColorPreset | null) => void;
  onChangeLutIntensity: (intensity: number) => void;
  onClearActiveLut: () => void;
  onImportCubeFile: (file: File) => void;
  onDeleteCustomPreset: (id: string) => void;

  // Retouch / Skin Smooth / Crop
  activeTool: RetouchTool;
  onSelectTool: (tool: RetouchTool) => void;
  objectRemovalMode?: ObjectRemovalMode;
  onChangeObjectRemovalMode?: (mode: ObjectRemovalMode) => void;
  objectRemovalStatus?: string | null;
  hasSmartSelectMask?: boolean;
  smartSelectBusy?: boolean;
  onClearSmartSelect?: () => void;
  onConfirmSmartSelectRemoval?: () => void;
  lensBlur?: LensBlurState;
  lensBlurStatus?: string | null;
  lensBlurBusy?: boolean;
  onToggleLensBlur?: (enabled: boolean) => void;
  onUpdateLensBlur?: (patch: Partial<LensBlurState>) => void;
  onApplyLensBlur?: () => void;
  onResetLensBlur?: () => void;
  upscaleScale?: 2 | 4;
  upscaleStatus?: string | null;
  upscaleBusy?: boolean;
  onChangeUpscaleScale?: (scale: 2 | 4) => void;
  onRunUpscale?: (scale?: 2 | 4) => void;
  onCancelUpscale?: () => void;
  brushSettings: RetouchBrushSettings;
  onUpdateBrushSettings: (patch: Partial<RetouchBrushSettings>) => void;
  cropRect: CropRect | null;
  cropAspect: CropAspectPreset;
  onStartCrop: () => void;
  onChangeCropAspect: (aspect: CropAspectPreset) => void;
  onApplyCrop: () => void;
  onCancelCrop: () => void;
  expandActive?: boolean;
  expandPreset?: CanvasExpandPreset;
  expandPadding?: CanvasExpandPadding | null;
  expandStatus?: string | null;
  expandBusy?: boolean;
  onToggleExpand?: (active?: boolean) => void;
  onSelectExpandPreset?: (preset: CanvasExpandPreset) => void;
  onApplyExpand?: () => void;
  onCancelExpand?: () => void;
  autopilotReport?: AutopilotReport | null;
  autopilotBusy?: boolean;
  autopilotLightApplied?: boolean;
  onRunAutopilot?: () => void;
  onApplyAutopilotLight?: () => void;
  onDismissAutopilot?: () => void;
  onUpdateSkinSmooth: (patch: Partial<SkinSmoothConfig>, recordHistory?: boolean) => void;

  // Masks & AI Segmentation
  selectedMaskId: string | null;
  showMaskOverlay: boolean;
  maskBrushRadius: number;
  bgRemovalStatus: string | null;
  skyReplaceStatus: string | null;
  activeAiBackend: string | null;
  onSelectMask: (id: string, layerId?: string) => void;
  onToggleMaskOverlay: () => void;
  onCreateMask: (kind: LocalMaskKind) => void;
  onUpdateMask: (
    id: string,
    patch: Partial<PhotoLocalMask>,
    recordHistory?: boolean,
    layerId?: string,
  ) => void;
  onUpdateMaskAdjustment: <K extends keyof LocalMaskAdjustments>(
    id: string,
    key: K,
    value: LocalMaskAdjustments[K],
  ) => void;
  onResetMaskAdjustments: (id: string) => void;
  onDeleteMask: (id: string, layerId?: string) => void;
  onMoveMaskStep: (layerId: string, maskId: string, delta: 1 | -1) => void;
  onChangeMaskBrushRadius: (r: number) => void;
  onRemoveBackground: () => void;
  onReplaceSky: (preset?: SkyPreset) => void;
  onUpdateLayerMask: (
    layerId: string,
    patch: Partial<LayerMaskData>,
    recordHistory?: boolean,
  ) => void;
  onRemoveLayerMask: (layerId: string) => void;
  onReplaceBackdrop: (
    mode: 'transparent' | 'solid' | 'gradient' | 'stock',
    payload?: {
      color?: string;
      color1?: string;
      color2?: string;
      stockUrl?: string;
      stockTitle?: string;
    },
  ) => void;
  onSelectSkyPreset: (preset: SkyPreset) => void;
  onUploadCustomSky: (file: File) => void;
  onPickR2SkyPhoto: (url: string, title: string) => void;
  onUpdateSkyConfig: (patch: Partial<SkyLayerConfig>, recordHistory?: boolean) => void;
  onRemoveSkyLayer: () => void;

  // Library & Filmstrip
  libraryViewMode: LibraryViewMode;
  onChangeLibraryViewMode: (mode: LibraryViewMode) => void;
  projectPhotos: FilmstripPhotoItem[];
  activePhotoId: string;
  photoMetaMap: Record<string, PhotoMeta>;
  onSelectProjectPhoto: (id: string) => void;
  onSelectStockPhoto: (item: PhotoLibraryItem) => void;
  onSetPhotoRating: (id: string, rating: number) => void;
  onImportImageClick: () => void;
  onImportFilmstripClick: () => void;
  onOpenNewModal: () => void;

  // Export & Project JSON
  exportQuality: number;
  onChangeExportQuality: (q: number) => void;
  onExportImage: (opts: { mime: ExportMime; quality: number; scale: 1 | 2 | 3 }) => void;
  onSaveJson: () => void;
  onLoadJsonClick: () => void;

  // Center Stage / Gallery content
  galleryElement?: ReactNode;
  children: ReactNode;
}

interface SliderSpec {
  key: keyof ColorAdjustments;
  label: string;
  min: number;
  max: number;
  step?: number;
  defaultVal?: number;
  format?: (v: number) => string;
}

const LIGHT_SLIDERS: SliderSpec[] = [
  { key: 'exposure', label: 'Exposure', min: -100, max: 100, format: (v) => `${v >= 0 ? '+' : ''}${(v / 20).toFixed(2)} EV` },
  { key: 'contrast', label: 'Contrast', min: -100, max: 100 },
  { key: 'highlights', label: 'Highlights', min: -100, max: 100 },
  { key: 'shadows', label: 'Shadows', min: -100, max: 100 },
  { key: 'whites', label: 'Whites', min: -100, max: 100 },
  { key: 'blacks', label: 'Blacks', min: -100, max: 100 },
];

const COLOR_SLIDERS: SliderSpec[] = [
  { key: 'temperature', label: 'Temperature', min: -100, max: 100 },
  { key: 'tint', label: 'Tint', min: -100, max: 100 },
  { key: 'vibrance', label: 'Vibrance', min: -100, max: 100 },
  { key: 'saturation', label: 'Saturation', min: -100, max: 100 },
];

const EFFECTS_SLIDERS: SliderSpec[] = [
  { key: 'texture', label: 'Texture', min: -100, max: 100 },
  { key: 'clarity', label: 'Clarity', min: -100, max: 100 },
  { key: 'dehaze', label: 'Dehaze', min: -100, max: 100 },
  { key: 'vignette', label: 'Vignette', min: -100, max: 100 },
  { key: 'grain', label: 'Film Grain', min: 0, max: 100 },
  { key: 'fade', label: 'Matte Fade', min: 0, max: 100 },
];

const CREATIVE_SLIDERS: SliderSpec[] = [
  { key: 'blur', label: 'Gaussian Blur', min: 0, max: 20, step: 0.5 },
  { key: 'motionBlur', label: 'Motion Blur', min: 0, max: 40, step: 1 },
  { key: 'glow', label: 'Glow / Bloom', min: 0, max: 100 },
  { key: 'duotone', label: 'Duotone', min: 0, max: 100 },
  { key: 'sepia', label: 'Sepia', min: 0, max: 100 },
  { key: 'halftone', label: 'Halftone', min: 0, max: 100 },
  { key: 'pixelate', label: 'Pixelate', min: 0, max: 100 },
  { key: 'invert', label: 'Invert', min: 0, max: 100 },
  { key: 'grayscale', label: 'Grayscale', min: 0, max: 100 },
  { key: 'chromaticAberration', label: 'Chromatic Aberration', min: 0, max: 100 },
];

const DETAIL_SLIDERS: SliderSpec[] = [
  { key: 'sharpen', label: 'Sharpening', min: 0, max: 100 },
  { key: 'sharpenRadius', label: 'Radius', min: 0.5, max: 5, step: 0.1, defaultVal: 1.5 },
  { key: 'sharpenDetail', label: 'Detail', min: 0, max: 100, defaultVal: 25 },
  { key: 'sharpenMasking', label: 'Masking', min: 0, max: 100, defaultVal: 0 },
  { key: 'noiseReduction', label: 'Noise Reduction', min: 0, max: 100 },
  { key: 'colorNoiseReduction', label: 'Color Noise', min: 0, max: 100 },
];

const CREATE_MASK_BUTTONS: { kind: LocalMaskKind; label: string; Icon: typeof User }[] = [
  { kind: 'subject', label: 'Subject', Icon: User },
  { kind: 'sky', label: 'Sky', Icon: CloudSun },
  { kind: 'background', label: 'Background', Icon: Layers },
  { kind: 'brush', label: 'Brush', Icon: Brush },
  { kind: 'linear', label: 'Linear', Icon: AlignJustify },
  { kind: 'radial', label: 'Radial', Icon: Circle },
  { kind: 'luminance', label: 'Luminance', Icon: Sliders },
  { kind: 'color', label: 'Color', Icon: Pipette },
];

const MASK_SLIDERS: {
  key: keyof LocalMaskAdjustments;
  label: string;
  min: number;
  max: number;
  step?: number;
}[] = [
  { key: 'exposure', label: 'Exposure', min: -5, max: 5, step: 0.05 },
  { key: 'contrast', label: 'Contrast', min: -100, max: 100 },
  { key: 'highlights', label: 'Highlights', min: -100, max: 100 },
  { key: 'shadows', label: 'Shadows', min: -100, max: 100 },
  { key: 'temperature', label: 'Temp', min: -100, max: 100 },
  { key: 'tint', label: 'Tint', min: -100, max: 100 },
  { key: 'saturation', label: 'Saturation', min: -100, max: 100 },
  { key: 'clarity', label: 'Clarity', min: -100, max: 100 },
  { key: 'dehaze', label: 'Dehaze', min: -100, max: 100 },
  { key: 'sharpness', label: 'Sharpness', min: 0, max: 100 },
];

function detectClientComputeMode(): 'WebGPU Ready' | 'WASM Mode' {
  if (typeof navigator !== 'undefined' && 'gpu' in navigator) {
    return 'WebGPU Ready';
  }
  return 'WASM Mode';
}

function formatMegapixels(w: number, h: number): string {
  const mp = (w * h) / 1_000_000;
  return mp >= 10 ? `${mp.toFixed(0)} MP` : `${mp.toFixed(1)} MP`;
}

export function DesktopPhotoWorkspace({
  projectName,
  saveStatus,
  docWidth,
  docHeight,
  canUndo,
  canRedo,
  showBefore,
  pressHoldBefore,
  isFullScreen,
  onToggleFullScreen,
  onExitFullScreen,
  onNavigateHome,
  onUndo,
  onRedo,
  viewportMetrics,
  onSetZoomPreset,
  onSetStagePan,
  snapEnabled,
  showGrid,
  onToggleSnap,
  onToggleGrid,
  layers,
  selectedLayerId,
  targetImageLayer,
  skyLayer,
  transparentBackground,
  backgroundColor,
  backgroundGradient,
  onSelectLayer,
  onToggleLayerVisibility,
  onDeleteLayer,
  colorPresets,
  onBeginEdit,
  onChangeAdjustment,
  onPatchAdjustments,
  onAutoFix,
  onResetAdjustments,
  onApplyColorPreset,
  onHoverColorPreset,
  onChangeLutIntensity,
  onClearActiveLut,
  onImportCubeFile,
  onDeleteCustomPreset,
  activeTool,
  onSelectTool,
  objectRemovalMode = 'brush',
  onChangeObjectRemovalMode,
  objectRemovalStatus = null,
  hasSmartSelectMask = false,
  smartSelectBusy = false,
  onClearSmartSelect,
  onConfirmSmartSelectRemoval,
  lensBlur = DEFAULT_LENS_BLUR,
  lensBlurStatus = null,
  lensBlurBusy = false,
  onToggleLensBlur,
  onUpdateLensBlur,
  onApplyLensBlur,
  onResetLensBlur,
  upscaleScale: aiUpscaleScale = 2,
  upscaleStatus = null,
  upscaleBusy = false,
  onChangeUpscaleScale,
  onRunUpscale,
  onCancelUpscale,
  brushSettings,
  onUpdateBrushSettings,
  cropRect,
  cropAspect,
  onStartCrop,
  onChangeCropAspect,
  onApplyCrop,
  onCancelCrop,
  expandActive = false,
  expandPreset = '16:9',
  expandPadding = null,
  expandStatus = null,
  expandBusy = false,
  onToggleExpand,
  onSelectExpandPreset,
  onApplyExpand,
  onCancelExpand,
  autopilotReport = null,
  autopilotBusy = false,
  autopilotLightApplied = false,
  onRunAutopilot,
  onApplyAutopilotLight,
  onDismissAutopilot,
  onUpdateSkinSmooth,
  selectedMaskId,
  showMaskOverlay,
  maskBrushRadius,
  bgRemovalStatus,
  skyReplaceStatus,
  activeAiBackend,
  onSelectMask,
  onToggleMaskOverlay,
  onCreateMask,
  onUpdateMask,
  onUpdateMaskAdjustment,
  onResetMaskAdjustments,
  onDeleteMask,
  onMoveMaskStep,
  onChangeMaskBrushRadius,
  onRemoveBackground,
  onReplaceSky,
  onUpdateLayerMask,
  onRemoveLayerMask,
  onReplaceBackdrop,
  onSelectSkyPreset,
  onUploadCustomSky,
  onPickR2SkyPhoto,
  onUpdateSkyConfig,
  onRemoveSkyLayer,
  libraryViewMode,
  onChangeLibraryViewMode,
  projectPhotos,
  activePhotoId,
  photoMetaMap,
  onSelectProjectPhoto,
  onSelectStockPhoto,
  onSetPhotoRating,
  onImportImageClick,
  onImportFilmstripClick,
  onOpenNewModal,
  exportQuality,
  onChangeExportQuality,
  onExportImage,
  onSaveJson,
  onLoadJsonClick,
  galleryElement,
  children,
}: DesktopPhotoWorkspaceProps) {
  const [topMode, setTopMode] = useState<DesktopTopMode>('enhance');
  const [inspectorTab, setInspectorTab] = useState<DesktopInspectorTab>('enhance');
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [compareMode, setCompareMode] = useState<DesktopCompareMode>('split');
  const [splitPercent, setSplitPercent] = useState<number>(50);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [zoomMenuOpen, setZoomMenuOpen] = useState(false);

  // Left sidebar accordion states
  const [presetSearch, setPresetSearch] = useState('');
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    default: true,
    portrait: true,
    bw: false,
    user: false,
  });
  const [batchQueueOpen, setBatchQueueOpen] = useState(false);

  // Enhance card states
  const [upscaleEnabled, setUpscaleEnabled] = useState(false);
  const [upscaleScale, setUpscaleScale] = useState<1 | 2 | 3>(2);
  const [sharpenMode, setSharpenMode] = useState<'standard' | 'clarity' | 'micro'>('standard');

  // Color accordion states
  const [colorSections, setColorSections] = useState({
    light: true,
    color: true,
    curves: false,
    grading: false,
    effects: false,
    creative: false,
    detail: false,
  });
  const [activeHslChannel, setActiveHslChannel] = useState<HslChannel>('red');

  // Export state
  const [exportMime, setExportMime] = useState<ExportMime>('image/png');
  const [exportScale, setExportScale] = useState<1 | 2 | 3>(1);

  // Live preset thumbnails & RGB histogram
  const [presetThumbs, setPresetThumbs] = useState<Record<string, string>>({});
  const [histogram, setHistogram] = useState<HistogramData | null>(null);
  const thumbCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const gradedThumbRef = useRef<HTMLCanvasElement | null>(null);
  const cubeInputRef = useRef<HTMLInputElement | null>(null);
  const filmstripTrackRef = useRef<HTMLDivElement | null>(null);
  const navBoxRef = useRef<HTMLDivElement | null>(null);
  const splitDragRef = useRef(false);
  const navDragRef = useRef(false);

  const clientComputeMode = useMemo(() => detectClientComputeMode(), []);
  const effectiveStatusLabel = activeAiBackend
    ? `AI: ${activeAiBackend}`
    : clientComputeMode;

  const adj: ColorAdjustments = useMemo(
    () => ({
      ...DEFAULT_ADJUSTMENTS,
      ...(targetImageLayer?.adjustments ?? {}),
    }),
    [targetImageLayer?.adjustments],
  );

  const skinSmooth: SkinSmoothConfig = useMemo(
    () => ({
      ...DEFAULT_SKIN_SMOOTH,
      ...(targetImageLayer?.skinSmooth ?? {}),
    }),
    [targetImageLayer?.skinSmooth],
  );

  const adjKey = JSON.stringify(adj);
  const lutKey = targetImageLayer?.activeLut
    ? `${targetImageLayer.activeLut.id}:${targetImageLayer.activeLut.intensity}`
    : 'none';
  const masksKey = targetImageLayer?.localMasks
    ? JSON.stringify(targetImageLayer.localMasks)
    : 'none';

  // Live RGB Histogram computation
  useEffect(() => {
    if (!targetImageLayer?.src) {
      setHistogram(null);
      return;
    }
    let active = true;
    loadHtmlImage(targetImageLayer.src)
      .then((img) => {
        if (!active) return;
        const sw = Math.min(180, Math.max(32, img.naturalWidth || img.width));
        const sh = Math.min(180, Math.max(32, img.naturalHeight || img.height));
        if (!thumbCanvasRef.current) {
          thumbCanvasRef.current = document.createElement('canvas');
        }
        const thumb = thumbCanvasRef.current;
        if (thumb.width !== sw) thumb.width = sw;
        if (thumb.height !== sh) thumb.height = sh;
        const tctx = thumb.getContext('2d');
        if (!tctx) return;
        tctx.clearRect(0, 0, sw, sh);
        tctx.drawImage(img, 0, 0, sw, sh);

        const hasLut = Boolean(
          targetImageLayer.activeLut?.cubeLut && targetImageLayer.activeLut.intensity > 0,
        );
        const hasMasks = hasActiveLocalMasks(targetImageLayer.localMasks);
        const needsGrade =
          !(showBefore || pressHoldBefore) &&
          (!isNeutralAdjustments(adj) || hasLut || hasMasks);

        if (needsGrade) {
          if (!gradedThumbRef.current) {
            gradedThumbRef.current = document.createElement('canvas');
          }
          const processor = getColorGradingProcessor();
          const graded = processor.process(
            thumb,
            adj,
            gradedThumbRef.current,
            targetImageLayer.activeLut,
            targetImageLayer.localMasks,
          );
          setHistogram(computeHistogramFromSource(graded));
        } else {
          setHistogram(computeHistogramFromSource(thumb));
        }
      })
      .catch(() => {
        if (active) setHistogram(null);
      });
    return () => {
      active = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetImageLayer?.src, adjKey, lutKey, masksKey, showBefore, pressHoldBefore]);

  // Live-only Preset thumbnails generated from the active photo
  useEffect(() => {
    if (!targetImageLayer?.src) {
      setPresetThumbs({});
      return;
    }
    let cancelled = false;
    const TW = 56;
    const TH = 38;
    loadHtmlImage(targetImageLayer.src)
      .then((img) => {
        if (cancelled) return;
        const baseCanvas = document.createElement('canvas');
        baseCanvas.width = TW;
        baseCanvas.height = TH;
        const bctx = baseCanvas.getContext('2d');
        if (!bctx) return;
        const iw = Math.max(1, img.naturalWidth || img.width);
        const ih = Math.max(1, img.naturalHeight || img.height);
        const scale = Math.max(TW / iw, TH / ih);
        const dw = iw * scale;
        const dh = ih * scale;
        bctx.drawImage(img, (TW - dw) / 2, (TH - dh) / 2, dw, dh);

        const processor = getColorGradingProcessor();
        const workCanvas = document.createElement('canvas');
        workCanvas.width = TW;
        workCanvas.height = TH;

        const next: Record<string, string> = {};
        for (const preset of colorPresets) {
          if (cancelled) return;
          try {
            const pAdj = preset.cubeLut
              ? { ...DEFAULT_ADJUSTMENTS }
              : {
                  ...DEFAULT_ADJUSTMENTS,
                  ...scalePhotoAdjustments(preset.photoAdjustments, 100),
                };
            const lutState = preset.cubeLut
              ? {
                  id: preset.id,
                  name: preset.name,
                  intensity: 100,
                  cubeLut: preset.cubeLut,
                }
              : null;
            const graded = processor.process(baseCanvas, pAdj, workCanvas, lutState);
            next[preset.id] = graded.toDataURL('image/jpeg', 0.78);
          } catch {
            // ignore tainted
          }
        }
        if (!cancelled) setPresetThumbs(next);
      })
      .catch(() => {
        if (!cancelled) setPresetThumbs({});
      });
    return () => {
      cancelled = true;
    };
  }, [targetImageLayer?.src, colorPresets]);

  // Clear preset hover when unmounting
  useEffect(() => {
    return () => onHoverColorPreset(null);
  }, [onHoverColorPreset]);

  // Group presets into the 4 reference accordion categories
  const presetGroups = useMemo(() => {
    const q = presetSearch.trim().toLowerCase();
    const filtered = q
      ? colorPresets.filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            p.description.toLowerCase().includes(q) ||
            p.category.toLowerCase().includes(q),
        )
      : colorPresets;

    const defaultItems = filtered.filter(
      (p) => p.category === 'editorial' || p.category === 'cinematic',
    );
    const portraitItems = filtered.filter((p) => p.category === 'film');
    const bwItems = filtered.filter((p) => p.category === 'bw');
    const userItems = filtered.filter(
      (p) => p.category === 'custom' || p.category === 'lut' || !p.isBuiltIn,
    );

    return [
      { id: 'default', label: 'Default Enhancements', items: defaultItems },
      { id: 'portrait', label: 'Portrait Retouch', items: portraitItems },
      { id: 'bw', label: 'Black & White Detail', items: bwItems },
      { id: 'user', label: 'User Presets', items: userItems },
    ];
  }, [colorPresets, presetSearch]);

  // Filmstrip entries combining project photos + R2 starter library
  const filmstripEntries = useMemo(() => {
    const projectById = new Map<string, FilmstripPhotoItem>();
    for (const p of projectPhotos) projectById.set(p.id, p);

    const projectList = projectPhotos
      .filter((p) => !photoMetaMap[p.id]?.deleted)
      .map((p) => ({
        id: p.id,
        title: p.title,
        thumbUrl: p.thumbUrl,
        edited: Boolean(p.edited),
        source: p.source,
        projectItem: p as FilmstripPhotoItem | undefined,
        stockItem: undefined as PhotoLibraryItem | undefined,
      }));

    const stockList = PHOTO_STARTER_LIBRARY.filter(
      (s) => !photoMetaMap[s.id]?.deleted && !projectById.has(s.id),
    ).map((s) => ({
      id: s.id,
      title: s.title,
      thumbUrl: s.thumbUrl,
      edited: false,
      source: 'stock' as const,
      projectItem: undefined as FilmstripPhotoItem | undefined,
      stockItem: s as PhotoLibraryItem | undefined,
    }));

    return [...projectList, ...stockList];
  }, [projectPhotos, photoMetaMap]);

  const activeFilmstripIndex = Math.max(
    0,
    filmstripEntries.findIndex((e) => e.id === activePhotoId),
  );

  // Sync top mode & inspector tab
  const handleSelectTopMode = useCallback(
    (mode: DesktopTopMode) => {
      setTopMode(mode);
      if (mode === 'library') {
        onChangeLibraryViewMode(libraryViewMode === 'grid' ? 'filmstrip' : 'grid');
      } else {
        if (libraryViewMode !== 'filmstrip') onChangeLibraryViewMode('filmstrip');
        setRightCollapsed(false);
        if (mode === 'enhance') setInspectorTab('enhance');
        else if (mode === 'color') setInspectorTab('color');
        else if (mode === 'export') setInspectorTab('export');
      }
    },
    [libraryViewMode, onChangeLibraryViewMode],
  );

  // Navigator red viewport rectangle math
  const navViewportRect = useMemo(() => {
    if (!viewportMetrics || viewportMetrics.docWidth <= 0 || viewportMetrics.docHeight <= 0) {
      return { leftPct: 0, topPct: 0, widthPct: 100, heightPct: 100, canPan: false };
    }
    const { zoom, artboardX, artboardY, viewportWidth, viewportHeight, docWidth: dw, docHeight: dh } =
      viewportMetrics;
    const scaledW = dw * zoom;
    const scaledH = dh * zoom;
    const visLeft = Math.max(0, -artboardX) / Math.max(1, scaledW);
    const visTop = Math.max(0, -artboardY) / Math.max(1, scaledH);
    const visRight = Math.min(scaledW, viewportWidth - artboardX) / Math.max(1, scaledW);
    const visBottom = Math.min(scaledH, viewportHeight - artboardY) / Math.max(1, scaledH);

    const widthPct = Math.max(8, Math.min(100, (visRight - visLeft) * 100));
    const heightPct = Math.max(8, Math.min(100, (visBottom - visTop) * 100));
    const leftPct = Math.max(0, Math.min(100 - widthPct, visLeft * 100));
    const topPct = Math.max(0, Math.min(100 - heightPct, visTop * 100));
    const canPan = widthPct < 99 || heightPct < 99;
    return { leftPct, topPct, widthPct, heightPct, canPan };
  }, [viewportMetrics]);

  const updatePanFromNavPointer = useCallback(
    (clientX: number, clientY: number) => {
      const box = navBoxRef.current;
      if (!box || !viewportMetrics) return;
      const rect = box.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const u = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
      const v = Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
      const scaledW = viewportMetrics.docWidth * viewportMetrics.zoom;
      const scaledH = viewportMetrics.docHeight * viewportMetrics.zoom;
      const desiredPanX = (0.5 - u) * scaledW;
      const desiredPanY = (0.5 - v) * scaledH;
      onSetStagePan(desiredPanX, desiredPanY);
    },
    [viewportMetrics, onSetStagePan],
  );

  // Split slider pointer dragging
  const handleSplitPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      splitDragRef.current = true;
    },
    [],
  );

  const handleSplitPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (!splitDragRef.current || !viewportMetrics) return;
      const stageParent = e.currentTarget.closest('.dp-canvas-stage-wrap');
      if (!stageParent) return;
      const rect = stageParent.getBoundingClientRect();
      const artLeft = rect.left + viewportMetrics.artboardX;
      const artWidth = Math.max(1, viewportMetrics.docWidth * viewportMetrics.zoom);
      const pct = ((e.clientX - artLeft) / artWidth) * 100;
      setSplitPercent(Math.max(2, Math.min(98, pct)));
    },
    [viewportMetrics],
  );

  const handleSplitPointerUp = useCallback((e: ReactPointerEvent<HTMLDivElement>) => {
    splitDragRef.current = false;
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // ignore
    }
  }, []);

  const handleCubeFileChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) onImportCubeFile(file);
  };

  const handleFilmstripWheel = (e: WheelEvent<HTMLDivElement>) => {
    const el = filmstripTrackRef.current;
    if (!el) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      el.scrollLeft += e.deltaY;
    }
  };

  const effectiveScale = upscaleEnabled ? upscaleScale : exportScale;
  const outputWidth = docWidth * effectiveScale;
  const outputHeight = docHeight * effectiveScale;
  const formatLabel =
    exportMime === 'image/jpeg' ? 'JPEG' : exportMime === 'image/webp' ? 'WebP' : 'PNG';

  const denoiseEnabled = (adj.noiseReduction ?? 0) > 0 || (adj.colorNoiseReduction ?? 0) > 0;
  const sharpenEnabled = (adj.sharpen ?? 0) > 0;
  const objectRemovalActive = activeTool === 'spot-heal' || activeTool === 'clone-stamp';

  const activeLocalMask = useMemo(() => {
    const masks = targetImageLayer?.localMasks ?? [];
    return masks.find((m) => m.id === selectedMaskId) ?? masks[0] ?? null;
  }, [targetImageLayer?.localMasks, selectedMaskId]);

  const topDownLayers = useMemo(() => [...layers].reverse(), [layers]);

  const currentZoomPct = Math.round((viewportMetrics?.zoom ?? 1) * 100);
  const showSplitOverlay =
    compareMode === 'split' &&
    !showBefore &&
    !pressHoldBefore &&
    !cropRect &&
    activeTool === 'select' &&
    libraryViewMode === 'filmstrip' &&
    Boolean(targetImageLayer?.src) &&
    Boolean(viewportMetrics);

  const showSideBySideOverlay =
    compareMode === 'side-by-side' &&
    !cropRect &&
    libraryViewMode === 'filmstrip' &&
    Boolean(targetImageLayer?.src);

  const renderSlider = (spec: SliderSpec) => {
    const raw = (adj[spec.key] as number | undefined) ?? spec.defaultVal ?? 0;
    const valText = spec.format
      ? spec.format(raw)
      : Number.isInteger(raw)
        ? `${raw}`
        : raw.toFixed(1);
    const pct = ((raw - spec.min) / Math.max(0.0001, spec.max - spec.min)) * 100;
    return (
      <div key={String(spec.key)} className="dp-slider-row">
        <div className="dp-slider-head">
          <span className="dp-slider-label">{spec.label}</span>
          <span className="dp-slider-val mono">{valText}</span>
        </div>
        <input
          type="range"
          min={spec.min}
          max={spec.max}
          step={spec.step ?? 1}
          value={raw}
          disabled={!targetImageLayer || showBefore || pressHoldBefore}
          onPointerDown={onBeginEdit}
          onDoubleClick={() => {
            onBeginEdit();
            onChangeAdjustment(spec.key, (spec.defaultVal ?? 0) as never);
          }}
          onChange={(e) => onChangeAdjustment(spec.key, Number(e.target.value) as never)}
          className="dp-range"
          style={{ '--dp-pct': `${pct}%` } as React.CSSProperties}
        />
      </div>
    );
  };

  return (
    <div
      className={`dp-shell ${isFullScreen ? 'is-fullscreen' : ''}`}
      data-testid="desktop-photo-workspace"
    >
      <input
        ref={cubeInputRef}
        type="file"
        accept=".cube,text/plain"
        onChange={handleCubeFileChange}
        style={{ display: 'none' }}
      />

      {/* ============================================================ */}
      {/* FULL SCREEN FLOATING PILL (Top-Left: Exit Full Screen + Home) */}
      {/* ============================================================ */}
      {isFullScreen && (
        <div
          className="dp-fullscreen-pill"
          role="toolbar"
          aria-label="Full screen controls"
          data-testid="photo-fullscreen-pill"
        >
          <button
            id="photo-exit-fullscreen-btn"
            type="button"
            className="dp-fs-pill-btn primary"
            onClick={onExitFullScreen}
            title="Exit Full Screen (Esc or F)"
          >
            <Minimize2 size={14} />
            <span>Exit Full Screen</span>
          </button>
          <span className="dp-fs-pill-sep" />
          <button
            id="photo-fullscreen-home-btn"
            type="button"
            className="dp-fs-pill-btn"
            onClick={onNavigateHome}
            title="Back to Studio Home (H)"
          >
            <Home size={14} />
            <span>Home</span>
          </button>
        </div>
      )}

      {/* ============================================================ */}
      {/* TOP APP BAR (Slim Single Row)                                */}
      {/* ============================================================ */}
      {!isFullScreen && (
        <header className="dp-topbar" aria-label="Gleedwave Photo Top Bar">
          {/* LEFT: Home + Brand + Compact Mode Tabs */}
          <div className="dp-top-left">
            <button
              id="photo-home-btn"
              type="button"
              className="dp-home-btn"
              onClick={onNavigateHome}
              title="Studio Home (H)"
              aria-label="Studio Home"
            >
              <Home size={14} />
              <span className="dp-home-label">Studio Home</span>
            </button>

            <div className="dp-brand">
              <GleedwaveEmblem size={20} />
              <span className="dp-brand-title">Gleedwave Photo</span>
            </div>

            <span className="dp-top-divider" />

            <nav className="dp-mode-tabs" role="tablist" aria-label="Photo Workspace Modes">
              {(
                [
                  { id: 'library', label: 'LIBRARY', Icon: LayoutGrid },
                  { id: 'enhance', label: 'ENHANCE', Icon: Sparkles },
                  { id: 'color', label: 'COLOR', Icon: Sliders },
                  { id: 'export', label: 'EXPORT', Icon: Download },
                ] as const
              ).map(({ id, label, Icon }) => {
                const isActive =
                  id === 'library'
                    ? libraryViewMode !== 'filmstrip' || topMode === 'library'
                    : libraryViewMode === 'filmstrip' && topMode === id;
                return (
                  <button
                    key={id}
                    id={`photo-nav-${id}`}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    className={`dp-mode-tab ${isActive ? 'active' : ''}`}
                    onClick={() => handleSelectTopMode(id)}
                  >
                    <Icon size={12} />
                    <span>{label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          {/* CENTER: Before/After Toggle + Zoom Dropdown + Undo/Redo */}
          <div className="dp-top-center">
            <div className="dp-seg-group" role="group" aria-label="Comparison view">
              <button
                id="photo-compare-single"
                type="button"
                className={`dp-seg-btn ${compareMode === 'single' ? 'active' : ''}`}
                onClick={() => setCompareMode('single')}
                title="Single View"
                aria-label="Single View"
              >
                <Square size={13} />
              </button>
              <button
                id="photo-compare-split"
                type="button"
                className={`dp-seg-btn ${compareMode === 'split' ? 'active' : ''}`}
                onClick={() => setCompareMode('split')}
                title="Split Slider (Before / After)"
                aria-label="Split Slider"
              >
                <SplitSquareHorizontal size={13} />
              </button>
              <button
                id="photo-compare-side"
                type="button"
                className={`dp-seg-btn ${compareMode === 'side-by-side' ? 'active' : ''}`}
                onClick={() => setCompareMode('side-by-side')}
                title="Side-by-Side Comparison"
                aria-label="Side-by-Side"
              >
                <Columns2 size={13} />
              </button>
            </div>

            <div className="dp-zoom-wrap">
              <button
                id="photo-zoom-dropdown-btn"
                type="button"
                className="dp-zoom-trigger mono"
                onClick={() => setZoomMenuOpen((v) => !v)}
                aria-expanded={zoomMenuOpen}
                title="Zoom presets"
              >
                <span>{currentZoomPct}%</span>
                <ChevronDown size={12} />
              </button>
              {zoomMenuOpen && (
                <div className="dp-zoom-menu" role="menu">
                  {(
                    [
                      { label: 'Fit', action: () => onSetZoomPreset('fit') },
                      { label: '1:1', action: () => onSetZoomPreset(1) },
                      { label: '100%', action: () => onSetZoomPreset(1) },
                      { label: '200%', action: () => onSetZoomPreset(2) },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.label}
                      type="button"
                      role="menuitem"
                      className="dp-zoom-item"
                      onClick={() => {
                        opt.action();
                        setZoomMenuOpen(false);
                      }}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="dp-seg-group" role="group" aria-label="History">
              <button
                id="photo-undo-btn"
                type="button"
                className="dp-seg-btn"
                onClick={onUndo}
                disabled={!canUndo}
                title="Undo (Cmd/Ctrl+Z)"
                aria-label="Undo"
              >
                <Undo2 size={13} />
              </button>
              <button
                id="photo-redo-btn"
                type="button"
                className="dp-seg-btn"
                onClick={onRedo}
                disabled={!canRedo}
                title="Redo (Cmd/Ctrl+Shift+Z)"
                aria-label="Redo"
              >
                <Redo2 size={13} />
              </button>
            </div>
          </div>

          {/* RIGHT: Client-Side Status Pill + Collapse Toggles + Full Screen */}
          <div className="dp-top-right">
            <span
              className="dp-status-pill"
              data-testid="photo-client-status-pill"
              title="100% client-side processing — zero server GPU"
            >
              <span className="dp-status-dot" />
              <span>{effectiveStatusLabel}</span>
            </span>

            <button
              id="photo-import-btn"
              type="button"
              className="dp-top-icon-btn"
              onClick={onImportImageClick}
              title="Import Image"
              aria-label="Import Image"
            >
              <Upload size={14} />
            </button>

            <button
              id="photo-toggle-left-btn"
              type="button"
              className={`dp-top-icon-btn ${!leftCollapsed ? 'active' : ''}`}
              onClick={() => setLeftCollapsed((v) => !v)}
              title={leftCollapsed ? 'Show Left Sidebar' : 'Hide Left Sidebar'}
              aria-label={leftCollapsed ? 'Show Left Sidebar' : 'Hide Left Sidebar'}
            >
              {leftCollapsed ? <PanelLeftOpen size={14} /> : <PanelLeftClose size={14} />}
            </button>

            <button
              id="photo-toggle-right-btn"
              type="button"
              className={`dp-top-icon-btn ${!rightCollapsed ? 'active' : ''}`}
              onClick={() => setRightCollapsed((v) => !v)}
              title={rightCollapsed ? 'Show Right Inspector' : 'Hide Right Inspector'}
              aria-label={rightCollapsed ? 'Show Right Inspector' : 'Hide Right Inspector'}
            >
              {rightCollapsed ? <PanelRightOpen size={14} /> : <PanelRightClose size={14} />}
            </button>

            <button
              id="photo-fullscreen-btn"
              type="button"
              className="dp-top-icon-btn"
              onClick={onToggleFullScreen}
              title="Full Screen (F)"
              aria-label="Toggle Full Screen"
            >
              <Maximize2 size={14} />
            </button>
          </div>
        </header>
      )}

      {/* ============================================================ */}
      {/* MAIN 4-ZONE WORKSPACE BODY                                   */}
      {/* ============================================================ */}
      <div className="dp-workspace-body">
        {/* ZONE 1: FAR-LEFT SLIM TOOL RAIL (Icons Only) */}
        {!isFullScreen && (
          <aside className="dp-tool-rail" aria-label="Photo Tools">
            <div className="dp-tool-rail-group">
              <button
                type="button"
                className={`dp-rail-btn ${activeTool === 'select' && !cropRect ? 'active' : ''}`}
                onClick={() => {
                  if (cropRect) onCancelCrop();
                  onSelectTool('select');
                }}
                title="Pointer / Select (V)"
                aria-label="Pointer Select"
              >
                <MousePointer2 size={16} />
              </button>

              <button
                id="photo-tool-crop"
                type="button"
                className={`dp-rail-btn ${cropRect ? 'active' : ''}`}
                onClick={() => {
                  if (cropRect) onCancelCrop();
                  else onStartCrop();
                }}
                title="Crop Tool (C)"
                aria-label="Crop"
              >
                <Crop size={16} />
              </button>

              <button
                id="photo-tool-heal"
                type="button"
                className={`dp-rail-btn ${objectRemovalActive ? 'active' : ''}`}
                onClick={() => {
                  if (cropRect) onCancelCrop();
                  onSelectTool(activeTool === 'spot-heal' ? 'select' : 'spot-heal');
                  setInspectorTab('enhance');
                  setRightCollapsed(false);
                }}
                title="Healing / Spot Remove"
                aria-label="Healing Spot Remove"
              >
                <Wand2 size={16} />
              </button>

              <button
                id="photo-tool-mask-brush"
                type="button"
                className={`dp-rail-btn ${activeTool === 'mask-brush' ? 'active' : ''}`}
                onClick={() => {
                  if (cropRect) onCancelCrop();
                  setInspectorTab('masks');
                  setRightCollapsed(false);
                  if (!activeLocalMask || activeLocalMask.kind !== 'brush') {
                    onCreateMask('brush');
                  } else {
                    onSelectTool('mask-brush');
                  }
                }}
                title="Mask Brush"
                aria-label="Mask Brush"
              >
                <Brush size={16} />
              </button>

              <button
                id="photo-tool-eyedropper"
                type="button"
                className={`dp-rail-btn ${activeTool === 'wb-eyedropper' ? 'active' : ''}`}
                onClick={() => {
                  if (cropRect) onCancelCrop();
                  onSelectTool(activeTool === 'wb-eyedropper' ? 'select' : 'wb-eyedropper');
                }}
                title="White Balance Eyedropper"
                aria-label="Eyedropper"
              >
                <Pipette size={16} />
              </button>

              <button
                id="photo-tool-pan"
                type="button"
                className={`dp-rail-btn ${activeTool === 'pan' ? 'active' : ''}`}
                onClick={() => onSelectTool(activeTool === 'pan' ? 'select' : 'pan')}
                title="Hand / Pan (Space)"
                aria-label="Hand Pan"
              >
                <Hand size={16} />
              </button>

              <button
                id="photo-tool-zoom"
                type="button"
                className="dp-rail-btn"
                onClick={() => {
                  if (currentZoomPct < 95) onSetZoomPreset(1);
                  else if (currentZoomPct < 190) onSetZoomPreset(2);
                  else onSetZoomPreset('fit');
                }}
                title="Zoom (Fit / 100% / 200%)"
                aria-label="Zoom"
              >
                <Search size={16} />
              </button>
            </div>

            <div className="dp-tool-rail-bottom">
              <div className="dp-settings-anchor">
                <button
                  id="photo-tool-settings"
                  type="button"
                  className={`dp-rail-btn ${settingsOpen ? 'active' : ''}`}
                  onClick={() => setSettingsOpen((v) => !v)}
                  title="Workspace Settings & Project"
                  aria-label="Settings"
                >
                  <Settings size={16} />
                </button>

                {settingsOpen && (
                  <div className="dp-settings-popover" role="dialog" aria-label="Workspace Settings">
                    <div className="dp-popover-head">
                      <span>Workspace</span>
                      <button
                        type="button"
                        className="dp-icon-xs"
                        onClick={() => setSettingsOpen(false)}
                        aria-label="Close settings"
                      >
                        <X size={12} />
                      </button>
                    </div>
                    <button
                      type="button"
                      className={`dp-popover-item ${snapEnabled ? 'active' : ''}`}
                      onClick={onToggleSnap}
                    >
                      <Magnet size={13} />
                      <span>Magnetic Snap Guides</span>
                      <span className="dp-popover-val">{snapEnabled ? 'On' : 'Off'}</span>
                    </button>
                    <button
                      type="button"
                      className={`dp-popover-item ${showGrid ? 'active' : ''}`}
                      onClick={onToggleGrid}
                    >
                      <Grid3x3 size={13} />
                      <span>Rule-of-Thirds Grid</span>
                      <span className="dp-popover-val">{showGrid ? 'On' : 'Off'}</span>
                    </button>
                    <div className="dp-popover-sep" />
                    <button
                      type="button"
                      className="dp-popover-item"
                      onClick={() => {
                        setSettingsOpen(false);
                        onOpenNewModal();
                      }}
                    >
                      <ImageIcon size={13} />
                      <span>New Document / Templates</span>
                    </button>
                    <button
                      type="button"
                      className="dp-popover-item"
                      onClick={() => {
                        setSettingsOpen(false);
                        onSaveJson();
                      }}
                    >
                      <Save size={13} />
                      <span>Save Project JSON</span>
                    </button>
                    <button
                      type="button"
                      className="dp-popover-item"
                      onClick={() => {
                        setSettingsOpen(false);
                        onLoadJsonClick();
                      }}
                    >
                      <FolderOpen size={13} />
                      <span>Load Project JSON</span>
                    </button>
                  </div>
                )}
              </div>
            </div>
          </aside>
        )}

        {/* ZONE 2: LEFT SIDEBAR (~260px, Collapsible) */}
        {!isFullScreen && !leftCollapsed && (
          <aside className="dp-left-sidebar" data-testid="photo-left-sidebar" aria-label="Navigator and Presets">
            {/* NAVIGATOR */}
            <section className="dp-panel-block dp-navigator-block">
              <div className="dp-block-header">
                <span className="dp-block-title">NAVIGATOR</span>
                <div className="dp-nav-zoom-btns">
                  <button
                    type="button"
                    className={`dp-nav-zbtn ${!navViewportRect.canPan ? 'active' : ''}`}
                    onClick={() => onSetZoomPreset('fit')}
                  >
                    FIT
                  </button>
                  <button
                    type="button"
                    className={`dp-nav-zbtn ${currentZoomPct === 100 ? 'active' : ''}`}
                    onClick={() => onSetZoomPreset(1)}
                  >
                    1:1
                  </button>
                  <button
                    type="button"
                    className={`dp-nav-zbtn ${currentZoomPct === 200 ? 'active' : ''}`}
                    onClick={() => onSetZoomPreset(2)}
                  >
                    2:1
                  </button>
                </div>
              </div>

              <div
                ref={navBoxRef}
                className="dp-nav-preview-wrap"
                onPointerDown={(e) => {
                  if (!navViewportRect.canPan) return;
                  e.currentTarget.setPointerCapture(e.pointerId);
                  navDragRef.current = true;
                  updatePanFromNavPointer(e.clientX, e.clientY);
                }}
                onPointerMove={(e) => {
                  if (!navDragRef.current) return;
                  updatePanFromNavPointer(e.clientX, e.clientY);
                }}
                onPointerUp={(e) => {
                  navDragRef.current = false;
                  try {
                    e.currentTarget.releasePointerCapture(e.pointerId);
                  } catch {
                    // ignore
                  }
                }}
              >
                {targetImageLayer?.src ? (
                  <img
                    src={targetImageLayer.src}
                    alt="Navigator preview"
                    className="dp-nav-thumb"
                    draggable={false}
                  />
                ) : (
                  <div className="dp-nav-empty">No Photo</div>
                )}
                <div
                  className="dp-nav-viewport-rect"
                  style={{
                    left: `${navViewportRect.leftPct}%`,
                    top: `${navViewportRect.topPct}%`,
                    width: `${navViewportRect.widthPct}%`,
                    height: `${navViewportRect.heightPct}%`,
                  }}
                />
              </div>
            </section>

            {/* PRESETS (Searchable Accordion, Live-Only Previews) */}
            <section className="dp-panel-block dp-presets-block" data-testid="photo-presets-panel">
              <div className="dp-block-header">
                <span className="dp-block-title">PRESETS</span>
                <button
                  type="button"
                  className="dp-icon-xs"
                  onClick={() => cubeInputRef.current?.click()}
                  title="Import .cube 3D LUT"
                  aria-label="Import .cube LUT"
                >
                  <Plus size={13} />
                </button>
              </div>

              <div className="dp-search-wrap">
                <Search size={12} className="dp-search-icon" />
                <input
                  type="text"
                  className="dp-search-input"
                  value={presetSearch}
                  onChange={(e) => setPresetSearch(e.target.value)}
                  placeholder="Search presets…"
                  aria-label="Search presets"
                />
                {presetSearch && (
                  <button
                    type="button"
                    className="dp-search-clear"
                    onClick={() => setPresetSearch('')}
                    aria-label="Clear search"
                  >
                    <X size={11} />
                  </button>
                )}
              </div>

              {targetImageLayer?.activeLut && (
                <div className="dp-active-preset-bar">
                  <div className="dp-active-preset-row">
                    <span className="dp-active-preset-name">
                      {targetImageLayer.activeLut.name}
                    </span>
                    <span className="dp-slider-val mono">
                      {targetImageLayer.activeLut.intensity}%
                    </span>
                    <button
                      type="button"
                      className="dp-icon-xs"
                      onClick={onClearActiveLut}
                      title="Clear preset"
                      aria-label="Clear preset"
                    >
                      <X size={11} />
                    </button>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={targetImageLayer.activeLut.intensity}
                    onPointerDown={onBeginEdit}
                    onChange={(e) => onChangeLutIntensity(Number(e.target.value))}
                    className="dp-range"
                    style={
                      {
                        '--dp-pct': `${targetImageLayer.activeLut.intensity}%`,
                      } as React.CSSProperties
                    }
                  />
                </div>
              )}

              <div className="dp-preset-accordion">
                {presetGroups.map((group) => {
                  const isOpen = openGroups[group.id] ?? false;
                  return (
                    <div key={group.id} className="dp-preset-group">
                      <button
                        type="button"
                        className="dp-preset-group-btn"
                        onClick={() =>
                          setOpenGroups((prev) => ({ ...prev, [group.id]: !prev[group.id] }))
                        }
                        aria-expanded={isOpen}
                      >
                        {isOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                        <span>{group.label}</span>
                        <span className="dp-group-count">{group.items.length}</span>
                      </button>

                      {isOpen && (
                        <div className="dp-preset-list">
                          {group.items.length === 0 ? (
                            <div className="dp-preset-empty">
                              {group.id === 'user'
                                ? 'Click + to load a .cube LUT'
                                : 'No matching presets'}
                            </div>
                          ) : (
                            group.items.map((preset) => {
                              const isActive =
                                targetImageLayer?.activeLut?.id === preset.id;
                              const thumb = presetThumbs[preset.id];
                              return (
                                <div
                                  key={preset.id}
                                  className={`dp-preset-item ${isActive ? 'active' : ''}`}
                                  onMouseEnter={() => onHoverColorPreset(preset)}
                                  onMouseLeave={() => onHoverColorPreset(null)}
                                >
                                  <button
                                    type="button"
                                    className="dp-preset-item-btn"
                                    onClick={() => {
                                      onHoverColorPreset(null);
                                      onApplyColorPreset(preset);
                                    }}
                                  >
                                    {thumb ? (
                                      <img
                                        src={thumb}
                                        alt=""
                                        className="dp-preset-mini-thumb"
                                      />
                                    ) : (
                                      <span className="dp-preset-dot" />
                                    )}
                                    <span className="dp-preset-name">
                                      {preset.name}
                                      {isActive ? ' (Active)' : ''}
                                    </span>
                                  </button>
                                  {!preset.isBuiltIn && (
                                    <button
                                      type="button"
                                      className="dp-icon-xs"
                                      onClick={() => onDeleteCustomPreset(preset.id)}
                                      title="Delete custom preset"
                                      aria-label={`Delete ${preset.name}`}
                                    >
                                      <Trash2 size={11} />
                                    </button>
                                  )}
                                </div>
                              );
                            })
                          )}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </section>

            {/* BATCH QUEUE */}
            <section className="dp-panel-block dp-batch-block">
              <button
                type="button"
                className="dp-block-header dp-batch-header-btn"
                onClick={() => setBatchQueueOpen((v) => !v)}
                aria-expanded={batchQueueOpen}
              >
                <span className="dp-block-title">BATCH QUEUE</span>
                {batchQueueOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
              </button>

              <div className="dp-batch-summary">
                <span>
                  {projectPhotos.length} Photo{projectPhotos.length === 1 ? '' : 's'} Selected
                </span>
                <button
                  type="button"
                  className="dp-icon-xs"
                  onClick={onImportFilmstripClick}
                  title="Add photos to queue"
                  aria-label="Add photos to batch queue"
                >
                  <Plus size={12} />
                </button>
              </div>

              {batchQueueOpen && (
                <div className="dp-batch-list">
                  {projectPhotos.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      className={`dp-batch-item ${p.id === activePhotoId ? 'active' : ''}`}
                      onClick={() => onSelectProjectPhoto(p.id)}
                    >
                      <img src={p.thumbUrl} alt="" className="dp-batch-thumb" />
                      <span className="dp-batch-title">{p.title}</span>
                    </button>
                  ))}
                </div>
              )}
            </section>
          </aside>
        )}

        {/* ZONE 3: CENTER CANVAS + BOTTOM FILMSTRIP */}
        <main className="dp-center-column">
          <div className="dp-canvas-stage-wrap">
            {libraryViewMode !== 'filmstrip' && galleryElement ? (
              galleryElement
            ) : (
              <>
                {children}

                {/* Interactive Before/After Split Slider Overlay */}
                {showSplitOverlay && targetImageLayer && viewportMetrics && (
                  <div
                    className="dp-split-overlay"
                    style={{
                      left: viewportMetrics.artboardX,
                      top: viewportMetrics.artboardY,
                      width: viewportMetrics.docWidth * viewportMetrics.zoom,
                      height: viewportMetrics.docHeight * viewportMetrics.zoom,
                    }}
                  >
                    <img
                      src={targetImageLayer.src}
                      alt="Before original"
                      className="dp-split-before-img"
                      draggable={false}
                      style={{
                        clipPath: `inset(0 ${100 - splitPercent}% 0 0)`,
                      }}
                    />

                    <span className="dp-compare-badge left">BEFORE · Original</span>
                    <span className="dp-compare-badge right">
                      AFTER · {targetImageLayer.activeLut?.name ?? 'Gleedwave Enhanced'}
                    </span>

                    <div
                      className="dp-split-divider"
                      style={{ left: `${splitPercent}%` }}
                      onPointerDown={handleSplitPointerDown}
                      onPointerMove={handleSplitPointerMove}
                      onPointerUp={handleSplitPointerUp}
                      role="slider"
                      aria-label="Before and After split position"
                      aria-valuemin={2}
                      aria-valuemax={98}
                      aria-valuenow={Math.round(splitPercent)}
                      tabIndex={0}
                      onKeyDown={(e) => {
                        if (e.key === 'ArrowLeft') setSplitPercent((p) => Math.max(2, p - 2));
                        if (e.key === 'ArrowRight') setSplitPercent((p) => Math.min(98, p + 2));
                      }}
                    >
                      <div className="dp-split-handle">
                        <ChevronLeft size={12} />
                        <ChevronRight size={12} />
                      </div>
                    </div>
                  </div>
                )}

                {/* Side-by-Side Comparison Overlay */}
                {showSideBySideOverlay && targetImageLayer && (
                  <div className="dp-side-overlay" aria-label="Side by Side Before View">
                    <div className="dp-side-half">
                      <span className="dp-compare-badge left">BEFORE · Original</span>
                      <img
                        src={targetImageLayer.src}
                        alt="Original before"
                        className="dp-side-img"
                        draggable={false}
                      />
                    </div>
                  </div>
                )}

                {/* Flash Original Indicator */}
                {(showBefore || pressHoldBefore) && (
                  <div className="dp-before-flash-badge">ORIGINAL (Release \ to return)</div>
                )}

                {/* Crop Aspect Bar when cropping */}
                {cropRect && (
                  <div className="dp-crop-toolbar">
                    {(['free', '1:1', '4:5', '3:2', '16:9', '9:16'] as CropAspectPreset[]).map(
                      (aspect) => (
                        <button
                          key={aspect}
                          type="button"
                          className={`dp-crop-aspect-btn ${cropAspect === aspect ? 'active' : ''}`}
                          onClick={() => onChangeCropAspect(aspect)}
                        >
                          {aspect === 'free' ? 'Free' : aspect}
                        </button>
                      ),
                    )}
                    {onToggleExpand && (
                      <button
                        type="button"
                        className="dp-crop-aspect-btn"
                        onClick={() => onToggleExpand(true)}
                      >
                        Extend
                      </button>
                    )}
                    <button type="button" className="dp-crop-apply-btn" onClick={onApplyCrop}>
                      Apply
                    </button>
                    <button type="button" className="dp-crop-cancel-btn" onClick={onCancelCrop}>
                      Cancel
                    </button>
                  </div>
                )}

                {/* Background Extend Bar when extending */}
                {expandActive && !cropRect && onSelectExpandPreset && onApplyExpand && onCancelExpand && (
                  <div className="dp-crop-toolbar" data-testid="desktop-expand-toolbar">
                    {(['16:9', '9:16', '1:1', '4:5', '+20%'] as CanvasExpandPreset[]).map(
                      (preset) => (
                        <button
                          key={preset}
                          type="button"
                          className={`dp-crop-aspect-btn ${expandPreset === preset ? 'active' : ''}`}
                          disabled={expandBusy}
                          onClick={() => onSelectExpandPreset(preset)}
                        >
                          {preset}
                        </button>
                      ),
                    )}
                    <button
                      type="button"
                      className="dp-crop-apply-btn"
                      disabled={expandBusy || !targetImageLayer}
                      onClick={onApplyExpand}
                    >
                      {expandBusy ? 'Extending…' : 'Extend'}
                    </button>
                    <button
                      type="button"
                      className="dp-crop-cancel-btn"
                      onClick={onCancelExpand}
                    >
                      Cancel
                    </button>
                  </div>
                )}

                {/* Subtle Bottom Metadata Pill */}
                {!cropRect && !expandActive && (
                  <div className="dp-canvas-meta-pill" data-testid="photo-canvas-meta-pill">
                    <span>{projectName || 'Studio Photo'}</span>
                    <span className="dp-meta-dot">·</span>
                    <span className="mono">
                      {docWidth} × {docHeight}
                    </span>
                    <span className="dp-meta-dot">·</span>
                    <span>{formatMegapixels(docWidth, docHeight)}</span>
                    <span className="dp-meta-dot">·</span>
                    <span>sRGB</span>
                    {saveStatus === 'saving' && (
                      <>
                        <span className="dp-meta-dot">·</span>
                        <span>Saving…</span>
                      </>
                    )}
                  </div>
                )}
              </>
            )}
          </div>

          {/* ZONE 5: BOTTOM FILMSTRIP BAR */}
          {!isFullScreen && (
            <section
              className="dp-filmstrip-section"
              data-testid="photo-filmstrip"
              aria-label="Photo Filmstrip"
            >
              <div className="dp-filmstrip-row">
                <div
                  ref={filmstripTrackRef}
                  className="dp-filmstrip-track"
                  onWheel={handleFilmstripWheel}
                  role="listbox"
                  aria-label="Photos"
                >
                  {filmstripEntries.map((entry) => {
                    const isActive = entry.id === activePhotoId;
                    const rating = photoMetaMap[entry.id]?.rating ?? 0;
                    return (
                      <div
                        key={entry.id}
                        role="option"
                        aria-selected={isActive}
                        tabIndex={0}
                        className={`dp-film-card ${isActive ? 'active' : ''}`}
                        onClick={() => {
                          if (entry.projectItem) onSelectProjectPhoto(entry.id);
                          else if (entry.stockItem) onSelectStockPhoto(entry.stockItem);
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault();
                            if (entry.projectItem) onSelectProjectPhoto(entry.id);
                            else if (entry.stockItem) onSelectStockPhoto(entry.stockItem);
                          }
                        }}
                      >
                        <div className="dp-film-thumb-wrap">
                          <img
                            src={entry.thumbUrl}
                            alt={entry.title}
                            loading="lazy"
                            decoding="async"
                            crossOrigin="anonymous"
                            className="dp-film-thumb"
                          />
                          {entry.edited && <span className="dp-film-edited-dot" title="Edited" />}
                        </div>
                        <div className="dp-film-meta">
                          <span className="dp-film-name" title={entry.title}>
                            {entry.title}
                          </span>
                          <div className="dp-film-stars" aria-label={`Rating ${rating} of 5`}>
                            {[1, 2, 3, 4, 5].map((n) => (
                              <button
                                key={n}
                                type="button"
                                className={`dp-star-btn ${n <= rating ? 'filled' : ''}`}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onSetPhotoRating(entry.id, rating === n ? 0 : n);
                                }}
                                aria-label={`Rate ${n} stars`}
                              >
                                <Star size={8} fill={n <= rating ? 'currentColor' : 'none'} />
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              <footer className="dp-bottom-statusbar">
                <span>
                  Selected: {activeFilmstripIndex + 1} of {filmstripEntries.length}
                </span>
                <span className="dp-meta-dot">•</span>
                <span className="mono">
                  {docWidth} × {docHeight} ({formatMegapixels(docWidth, docHeight)})
                </span>
                <span className="dp-meta-dot">•</span>
                <span>{effectiveStatusLabel}</span>
                <span className="dp-meta-dot">•</span>
                <span className="dp-status-ready">Ready</span>
              </footer>
            </section>
          )}
        </main>

        {/* ZONE 4: RIGHT INSPECTOR (~290px, Collapsible) */}
        {!isFullScreen && !rightCollapsed && (
          <aside
            className="dp-right-inspector"
            data-testid="photo-right-inspector"
            aria-label="Photo Inspector"
          >
            {/* LIVE RGB HISTOGRAM */}
            <section className="dp-histogram-block">
              <div className="dp-block-header">
                <span className="dp-block-title">HISTOGRAM</span>
                <button
                  type="button"
                  className="dp-icon-xs"
                  onClick={() => setRightCollapsed(true)}
                  title="Collapse Inspector"
                  aria-label="Collapse Inspector"
                >
                  <PanelRightClose size={13} />
                </button>
              </div>
              <div className="dp-histogram-canvas-wrap">
                <LiveHistogram histogram={histogram} theme="dark" />
              </div>
              <div className="dp-histogram-meta mono">
                <span>{projectName || 'Studio Photo'}</span>
                <span>·</span>
                <span>
                  {docWidth}×{docHeight}
                </span>
                <span>·</span>
                <span>{formatMegapixels(docWidth, docHeight)}</span>
              </div>
            </section>

            {/* INSPECTOR TABS */}
            <div className="dp-inspector-tabs" role="tablist" aria-label="Inspector Tabs">
              {(
                [
                  { id: 'enhance', label: 'ENHANCE' },
                  { id: 'color', label: 'COLOR' },
                  { id: 'masks', label: 'MASKS' },
                  { id: 'export', label: 'EXPORT' },
                ] as const
              ).map((tab) => (
                <button
                  key={tab.id}
                  id={`photo-inspector-tab-${tab.id}`}
                  type="button"
                  role="tab"
                  aria-selected={inspectorTab === tab.id}
                  className={`dp-inspector-tab ${inspectorTab === tab.id ? 'active' : ''}`}
                  onClick={() => {
                    setInspectorTab(tab.id);
                    if (tab.id !== 'masks') setTopMode(tab.id);
                  }}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* INSPECTOR SCROLLABLE BODY */}
            <div className="dp-inspector-scroll">
              {/* ---------- ENHANCE TAB ---------- */}
              {inspectorTab === 'enhance' && (
                <div className="dp-cards-stack">
                  {/* 0. Autopilot (100% Client-Side Instant Analysis) */}
                  {onRunAutopilot && (
                    <div className="dp-autopilot-card" data-testid="desktop-autopilot-card">
                      <div className="dp-autopilot-head">
                        <button
                          type="button"
                          className={`dp-autopilot-pill ${autopilotReport ? 'active' : ''}`}
                          disabled={autopilotBusy || !targetImageLayer}
                          onClick={onRunAutopilot}
                          data-testid="desktop-autopilot-btn"
                        >
                          <Sparkles size={12} />
                          <span>{autopilotBusy ? 'Scanning…' : 'Autopilot'}</span>
                        </button>
                        <span
                          className="dp-autopilot-summary"
                          role="status"
                          aria-live="polite"
                          data-testid="desktop-autopilot-summary"
                        >
                          {autopilotReport ? autopilotReport.summary : 'Instant photo check'}
                        </span>
                        {autopilotReport && onDismissAutopilot && (
                          <button
                            type="button"
                            className="dp-icon-xs"
                            onClick={onDismissAutopilot}
                            aria-label="Dismiss Autopilot suggestions"
                            title="Dismiss"
                          >
                            <X size={12} />
                          </button>
                        )}
                      </div>
                      {autopilotReport && (
                        <div
                          className="dp-autopilot-list"
                          data-testid="desktop-autopilot-suggestions"
                        >
                          {autopilotReport.recommendations.length === 0 ? (
                            <div className="dp-autopilot-reason">
                              Photo looks well-balanced — no auto fixes needed.
                            </div>
                          ) : (
                            <>
                              {autopilotReport.recommendations.map((rec) => (
                                <div key={rec.id} className="dp-autopilot-reason">
                                  • {rec.reason}
                                </div>
                              ))}
                              <div className="dp-autopilot-chips">
                                {autopilotReport.hasLightSuggestions && onApplyAutopilotLight && (
                                  <button
                                    type="button"
                                    className={`dp-pill-btn ${autopilotLightApplied ? '' : 'active'}`}
                                    onClick={onApplyAutopilotLight}
                                    data-testid="desktop-autopilot-apply-light"
                                  >
                                    {autopilotLightApplied ? (
                                      <>
                                        <Check size={12} /> Light Applied
                                      </>
                                    ) : (
                                      'Apply Light Balance'
                                    )}
                                  </button>
                                )}
                                {autopilotReport.suggestUpscale2x && onRunUpscale && (
                                  <button
                                    type="button"
                                    className="dp-pill-btn"
                                    disabled={upscaleBusy}
                                    onClick={() => onRunUpscale(2)}
                                    data-testid="desktop-autopilot-upscale"
                                  >
                                    Run 2× Upscale
                                  </button>
                                )}
                                {autopilotReport.suggestLensBlur && onToggleLensBlur && (
                                  <button
                                    type="button"
                                    className="dp-pill-btn"
                                    disabled={lensBlurBusy}
                                    onClick={() => onToggleLensBlur(true)}
                                    data-testid="desktop-autopilot-lens-blur"
                                  >
                                    Open Lens Blur
                                  </button>
                                )}
                              </div>
                            </>
                          )}
                        </div>
                      )}
                    </div>
                  )}

                  {/* 1. AI Upscale Card */}
                  <div className="dp-card">
                    <div className="dp-card-head">
                      <span className="dp-card-title">AI Upscale</span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={upscaleEnabled}
                        className={`dp-switch ${upscaleEnabled ? 'on' : ''}`}
                        onClick={() => setUpscaleEnabled((v) => !v)}
                        aria-label="Toggle AI Upscale"
                      />
                    </div>
                    <div className="dp-card-subnote">
                      Client-side high-res export scale (ONNX super-res model not loaded)
                    </div>
                    {upscaleEnabled && (
                      <div className="dp-card-body">
                        <div className="dp-row-inline">
                          <span className="dp-slider-label">Scale</span>
                          <div className="dp-pill-group">
                            {([1, 2, 3] as const).map((s) => (
                              <button
                                key={s}
                                type="button"
                                className={`dp-pill-btn ${upscaleScale === s ? 'active' : ''}`}
                                onClick={() => setUpscaleScale(s)}
                              >
                                {s}.0x
                              </button>
                            ))}
                          </div>
                        </div>
                        {renderSlider({
                          key: 'texture',
                          label: 'Texture Preservation',
                          min: -100,
                          max: 100,
                        })}
                      </div>
                    )}
                  </div>

                  {/* 2. Denoise Card */}
                  <div className="dp-card">
                    <div className="dp-card-head">
                      <span className="dp-card-title">Denoise</span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={denoiseEnabled}
                        className={`dp-switch ${denoiseEnabled ? 'on' : ''}`}
                        onClick={() => {
                          onBeginEdit();
                          if (denoiseEnabled) {
                            onPatchAdjustments({ noiseReduction: 0, colorNoiseReduction: 0 });
                          } else {
                            onPatchAdjustments({ noiseReduction: 35, colorNoiseReduction: 25 });
                          }
                        }}
                        aria-label="Toggle Denoise"
                      />
                    </div>
                    <div className="dp-card-body">
                      {renderSlider({
                        key: 'noiseReduction',
                        label: 'Strength',
                        min: 0,
                        max: 100,
                        format: (v) => `${Math.round(v)}%`,
                      })}
                      {renderSlider({
                        key: 'colorNoiseReduction',
                        label: 'Color Noise',
                        min: 0,
                        max: 100,
                        format: (v) => `${Math.round(v)}%`,
                      })}
                      {renderSlider({
                        key: 'sharpenDetail',
                        label: 'Detail Retention',
                        min: 0,
                        max: 100,
                        defaultVal: 25,
                        format: (v) => `${Math.round(v)}%`,
                      })}
                    </div>
                  </div>

                  {/* 3. Sharpen Card */}
                  <div className="dp-card">
                    <div className="dp-card-head">
                      <span className="dp-card-title">Sharpen</span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={sharpenEnabled}
                        className={`dp-switch ${sharpenEnabled ? 'on' : ''}`}
                        onClick={() => {
                          onBeginEdit();
                          if (sharpenEnabled) {
                            onPatchAdjustments({ sharpen: 0 });
                          } else {
                            onPatchAdjustments({ sharpen: 40, sharpenRadius: 1.5 });
                          }
                        }}
                        aria-label="Toggle Sharpen"
                      />
                    </div>
                    <div className="dp-card-body">
                      <div className="dp-row-inline">
                        <span className="dp-slider-label">Mode</span>
                        <select
                          className="dp-select"
                          value={sharpenMode}
                          onChange={(e) => {
                            const next = e.target.value as 'standard' | 'clarity' | 'micro';
                            setSharpenMode(next);
                            onBeginEdit();
                            if (next === 'clarity') {
                              onPatchAdjustments({ sharpen: 35, clarity: 22 });
                            } else if (next === 'micro') {
                              onPatchAdjustments({ sharpen: 55, sharpenRadius: 1.0, texture: 20 });
                            } else {
                              onPatchAdjustments({ sharpen: 40, sharpenRadius: 1.5 });
                            }
                          }}
                        >
                          <option value="standard">Standard Sharpen</option>
                          <option value="clarity">Clarity Boost</option>
                          <option value="micro">Micro-Detail</option>
                        </select>
                      </div>
                      {renderSlider({
                        key: 'sharpen',
                        label: 'Amount',
                        min: 0,
                        max: 100,
                        format: (v) => `${Math.round(v)}%`,
                      })}
                      {renderSlider({
                        key: 'sharpenRadius',
                        label: 'Radius',
                        min: 0.5,
                        max: 5,
                        step: 0.1,
                        defaultVal: 1.5,
                        format: (v) => `${v.toFixed(1)} px`,
                      })}
                    </div>
                  </div>

                  {/* 4. Face Recovery / Magic Smooth Skin Card */}
                  <div className="dp-card" data-testid="photo-skin-smooth-card">
                    <div className="dp-card-head">
                      <span className="dp-card-title">Face Recovery · Smooth Skin</span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={skinSmooth.enabled}
                        className={`dp-switch ${skinSmooth.enabled ? 'on' : ''}`}
                        onClick={() => {
                          const next = !skinSmooth.enabled;
                          onUpdateSkinSmooth({ enabled: next }, true);
                          if (!next && activeTool === 'skin-smooth-brush') {
                            onSelectTool('select');
                          } else if (next && skinSmooth.brushMode) {
                            onSelectTool('skin-smooth-brush');
                          }
                        }}
                        aria-label="Toggle Smooth Skin Retouch"
                      />
                    </div>
                    <div className="dp-card-body">
                      <div className="dp-slider-row">
                        <div className="dp-slider-head">
                          <span className="dp-slider-label">Strength</span>
                          <span className="dp-slider-val mono">{skinSmooth.amount}%</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={skinSmooth.amount}
                          disabled={!targetImageLayer}
                          onPointerDown={onBeginEdit}
                          onChange={(e) =>
                            onUpdateSkinSmooth(
                              { enabled: true, amount: Number(e.target.value) },
                              false,
                            )
                          }
                          className="dp-range"
                          style={{ '--dp-pct': `${skinSmooth.amount}%` } as React.CSSProperties}
                        />
                      </div>
                      <div className="dp-slider-row">
                        <div className="dp-slider-head">
                          <span className="dp-slider-label">Texture Preservation</span>
                          <span className="dp-slider-val mono">{skinSmooth.texture}%</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={skinSmooth.texture}
                          disabled={!targetImageLayer}
                          onPointerDown={onBeginEdit}
                          onChange={(e) =>
                            onUpdateSkinSmooth(
                              { enabled: true, texture: Number(e.target.value) },
                              false,
                            )
                          }
                          className="dp-range"
                          style={{ '--dp-pct': `${skinSmooth.texture}%` } as React.CSSProperties}
                        />
                      </div>
                      <div className="dp-row-inline">
                        <span className="dp-slider-label">Brush Mask Mode</span>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={skinSmooth.brushMode}
                          className={`dp-switch sm ${skinSmooth.brushMode ? 'on' : ''}`}
                          onClick={() => {
                            const nextBrush = !skinSmooth.brushMode;
                            onUpdateSkinSmooth({ enabled: true, brushMode: nextBrush }, true);
                            onSelectTool(nextBrush ? 'skin-smooth-brush' : 'select');
                          }}
                          aria-label="Toggle Smooth Skin Brush Mode"
                        />
                      </div>
                    </div>
                  </div>

                  {/* 5. Object Removal Card */}
                  <div className="dp-card">
                    <div className="dp-card-head">
                      <span className="dp-card-title">Object Removal</span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={objectRemovalActive}
                        className={`dp-switch ${objectRemovalActive ? 'on' : ''}`}
                        onClick={() =>
                          onSelectTool(objectRemovalActive ? 'select' : 'spot-heal')
                        }
                        aria-label="Toggle Object Removal Tool"
                      />
                    </div>
                    <div className="dp-card-body">
                      <div className="dp-pill-group full">
                        <button
                          type="button"
                          className={`dp-pill-btn ${activeTool === 'spot-heal' ? 'active' : ''}`}
                          onClick={() => onSelectTool('spot-heal')}
                        >
                          <Sparkles size={12} /> Remove
                        </button>
                        <button
                          type="button"
                          className={`dp-pill-btn ${activeTool === 'clone-stamp' ? 'active' : ''}`}
                          onClick={() => onSelectTool('clone-stamp')}
                        >
                          <Eraser size={12} /> Clone Stamp
                        </button>
                      </div>
                      {activeTool !== 'clone-stamp' && onChangeObjectRemovalMode && (
                        <div className="dp-pill-group full" role="group" aria-label="Object Removal Mode">
                          <button
                            type="button"
                            className={`dp-pill-btn ${objectRemovalMode === 'brush' ? 'active' : ''}`}
                            onClick={() => {
                              if (activeTool !== 'spot-heal') onSelectTool('spot-heal');
                              onChangeObjectRemovalMode('brush');
                            }}
                          >
                            <Brush size={12} /> Brush
                          </button>
                          <button
                            type="button"
                            className={`dp-pill-btn ${objectRemovalMode === 'click' ? 'active' : ''}`}
                            onClick={() => {
                              if (activeTool !== 'spot-heal') onSelectTool('spot-heal');
                              onChangeObjectRemovalMode('click');
                            }}
                          >
                            <MousePointerClick size={12} /> Click
                          </button>
                        </div>
                      )}
                      {activeTool === 'spot-heal' && objectRemovalMode === 'click' ? (
                        <div className="dp-action-slot">
                          {hasSmartSelectMask ? (
                            <div className="dp-pill-group full">
                              <button
                                type="button"
                                className="dp-pill-btn"
                                disabled={smartSelectBusy}
                                onClick={onClearSmartSelect}
                              >
                                <X size={12} /> Clear
                              </button>
                              <button
                                type="button"
                                className="dp-pill-btn active"
                                disabled={smartSelectBusy}
                                onClick={onConfirmSmartSelectRemoval}
                              >
                                <Check size={12} /> Remove
                              </button>
                            </div>
                          ) : (
                            <span className="dp-slider-label">
                              Click object to select · Alt+Click to exclude
                            </span>
                          )}
                        </div>
                      ) : (
                        <div className="dp-slider-row">
                          <div className="dp-slider-head">
                            <span className="dp-slider-label">Brush Size</span>
                            <span className="dp-slider-val mono">{brushSettings.size} px</span>
                          </div>
                          <input
                            type="range"
                            min={4}
                            max={160}
                            value={brushSettings.size}
                            onChange={(e) =>
                              onUpdateBrushSettings({ size: Number(e.target.value) })
                            }
                            className="dp-range"
                            style={
                              {
                                '--dp-pct': `${((brushSettings.size - 4) / 156) * 100}%`,
                              } as React.CSSProperties
                            }
                          />
                        </div>
                      )}
                      <div
                        className="dp-ai-status-slot"
                        role="status"
                        aria-live="polite"
                        data-testid="object-removal-status"
                      >
                        {objectRemovalStatus ?? ''}
                      </div>
                    </div>
                  </div>

                  {/* 6. AI Lens Blur (Depth Anything V2) Card */}
                  {onToggleLensBlur && (
                    <div className="dp-card" data-testid="desktop-lens-blur-card">
                      <div className="dp-card-head">
                        <span className="dp-card-title">AI Lens Blur</span>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={lensBlur.enabled}
                          disabled={!targetImageLayer || lensBlurBusy}
                          className={`dp-switch ${lensBlur.enabled ? 'on' : ''}`}
                          onClick={() => onToggleLensBlur(!lensBlur.enabled)}
                          aria-label="Toggle AI Lens Blur"
                        />
                      </div>
                      {(lensBlur.enabled || lensBlurStatus) && (
                        <div className="dp-card-body">
                          <div className="dp-slider-row">
                            <div className="dp-slider-head">
                              <span className="dp-slider-label">Blur</span>
                              <span className="dp-slider-val mono">
                                {Math.round(lensBlur.blurStrength)}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              value={lensBlur.blurStrength}
                              disabled={lensBlurBusy}
                              onChange={(e) =>
                                onUpdateLensBlur?.({ blurStrength: Number(e.target.value) })
                              }
                              className="dp-range"
                              style={
                                {
                                  '--dp-pct': `${lensBlur.blurStrength}%`,
                                } as React.CSSProperties
                              }
                            />
                          </div>
                          <div className="dp-slider-row">
                            <div className="dp-slider-head">
                              <span className="dp-slider-label">Focus</span>
                              <span className="dp-slider-val mono">
                                {Math.round(lensBlur.focusDistance)}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              value={lensBlur.focusDistance}
                              disabled={lensBlurBusy}
                              onChange={(e) =>
                                onUpdateLensBlur?.({ focusDistance: Number(e.target.value) })
                              }
                              className="dp-range"
                              style={
                                {
                                  '--dp-pct': `${lensBlur.focusDistance}%`,
                                } as React.CSSProperties
                              }
                            />
                          </div>
                          <div className="dp-slider-row">
                            <div className="dp-slider-head">
                              <span className="dp-slider-label">Range</span>
                              <span className="dp-slider-val mono">
                                {Math.round(lensBlur.focusRange)}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              value={lensBlur.focusRange}
                              disabled={lensBlurBusy}
                              onChange={(e) =>
                                onUpdateLensBlur?.({ focusRange: Number(e.target.value) })
                              }
                              className="dp-range"
                              style={
                                {
                                  '--dp-pct': `${lensBlur.focusRange}%`,
                                } as React.CSSProperties
                              }
                            />
                          </div>
                          <div className="dp-pill-group full">
                            <button
                              type="button"
                              className={`dp-pill-btn ${activeTool === 'lens-focus-picker' ? 'active' : ''}`}
                              disabled={lensBlurBusy}
                              onClick={() =>
                                onSelectTool(
                                  activeTool === 'lens-focus-picker'
                                    ? 'select'
                                    : 'lens-focus-picker',
                                )
                              }
                              title="Click subject on canvas to set focus plane"
                            >
                              <MousePointerClick size={12} /> Focus
                            </button>
                            <button
                              type="button"
                              className="dp-pill-btn"
                              disabled={lensBlurBusy}
                              onClick={onResetLensBlur}
                            >
                              <RotateCcw size={12} /> Reset
                            </button>
                            <button
                              type="button"
                              className="dp-pill-btn active"
                              disabled={lensBlurBusy}
                              onClick={onApplyLensBlur}
                            >
                              <Check size={12} /> Apply
                            </button>
                          </div>
                          <div
                            className="dp-ai-status-slot"
                            role="status"
                            aria-live="polite"
                            data-testid="lens-blur-status"
                          >
                            {lensBlurStatus ?? ''}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* 7. AI Upscale (SPAN 2x / 4x) Card */}
                  {onRunUpscale && (
                    <div className="dp-card" data-testid="desktop-upscale-card">
                      <div className="dp-card-head">
                        <span className="dp-card-title">AI Upscale</span>
                        <span className="dp-slider-val mono">{aiUpscaleScale}×</span>
                      </div>
                      <div className="dp-card-body">
                        <div className="dp-pill-group full">
                          <button
                            type="button"
                            className={`dp-pill-btn ${aiUpscaleScale === 2 ? 'active' : ''}`}
                            disabled={upscaleBusy}
                            onClick={() => onChangeUpscaleScale?.(2)}
                          >
                            2×
                          </button>
                          <button
                            type="button"
                            className={`dp-pill-btn ${aiUpscaleScale === 4 ? 'active' : ''}`}
                            disabled={upscaleBusy}
                            onClick={() => onChangeUpscaleScale?.(4)}
                          >
                            4×
                          </button>
                          {upscaleBusy ? (
                            <button
                              type="button"
                              className="dp-pill-btn"
                              onClick={onCancelUpscale}
                            >
                              <X size={12} /> Cancel
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="dp-pill-btn active"
                              disabled={!targetImageLayer}
                              onClick={() => onRunUpscale(aiUpscaleScale)}
                            >
                              <Sparkles size={12} /> Run
                            </button>
                          )}
                        </div>
                        <div
                          className="dp-ai-status-slot"
                          role="status"
                          aria-live="polite"
                          data-testid="upscale-status"
                        >
                          {upscaleStatus ?? ''}
                        </div>
                      </div>
                    </div>
                  )}

                  {/* 8. Background Extend (AI Outpaint via LaMa) Card */}
                  {onToggleExpand && onSelectExpandPreset && onApplyExpand && onCancelExpand && (
                    <div className="dp-card" data-testid="desktop-expand-card">
                      <div className="dp-card-head">
                        <span className="dp-card-title">Background Extend</span>
                        <label className="dp-switch">
                          <input
                            type="checkbox"
                            checked={expandActive}
                            disabled={expandBusy || !targetImageLayer}
                            onChange={(e) => onToggleExpand(e.target.checked)}
                            aria-label="Toggle Background Extend"
                            data-testid="desktop-expand-toggle"
                          />
                          <span className="dp-switch-track" />
                        </label>
                      </div>
                      <div className="dp-card-body">
                        <div className="dp-pill-group full">
                          {(['16:9', '9:16', '1:1', '4:5', '+20%'] as CanvasExpandPreset[]).map(
                            (preset) => (
                              <button
                                key={preset}
                                type="button"
                                className={`dp-pill-btn ${expandActive && expandPreset === preset ? 'active' : ''}`}
                                disabled={expandBusy || !targetImageLayer}
                                onClick={() => onSelectExpandPreset(preset)}
                                data-testid={`desktop-expand-preset-${preset.replace(/[^a-z0-9]/gi, '')}`}
                              >
                                {preset}
                              </button>
                            ),
                          )}
                        </div>
                        <div
                          className="dp-ai-status-slot"
                          role="status"
                          aria-live="polite"
                          data-testid="expand-status"
                          style={
                            !expandStatus && !(expandActive && expandPadding)
                              ? { color: '#71717a' }
                              : undefined
                          }
                        >
                          {expandStatus ??
                            (expandActive && expandPadding && targetImageLayer
                              ? `${targetImageLayer.naturalWidth + expandPadding.left + expandPadding.right} × ${targetImageLayer.naturalHeight + expandPadding.top + expandPadding.bottom}px`
                              : 'Best for skies, walls & simple backdrops')}
                        </div>
                        {expandActive && (
                          <div className="dp-pill-group full">
                            <button
                              type="button"
                              className="dp-pill-btn"
                              onClick={onCancelExpand}
                              data-testid="desktop-expand-cancel"
                            >
                              <X size={12} /> Cancel
                            </button>
                            <button
                              type="button"
                              className="dp-pill-btn active"
                              disabled={expandBusy || !targetImageLayer}
                              onClick={onApplyExpand}
                              data-testid="desktop-expand-apply"
                            >
                              <Maximize2 size={12} /> {expandBusy ? 'Extending…' : 'Extend'}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Quick Actions */}
                  <div className="dp-quick-actions-row">
                    <button
                      type="button"
                      className="dp-secondary-btn"
                      onClick={onAutoFix}
                      disabled={!targetImageLayer}
                    >
                      <Wand2 size={12} /> Auto-Enhance
                    </button>
                    <button
                      type="button"
                      className="dp-secondary-btn"
                      onClick={onResetAdjustments}
                      disabled={!targetImageLayer}
                    >
                      <RotateCcw size={12} /> Reset All
                    </button>
                  </div>
                </div>
              )}

              {/* ---------- COLOR TAB ---------- */}
              {inspectorTab === 'color' && (
                <div className="dp-cards-stack">
                  {/* Light Card */}
                  <div className="dp-card">
                    <button
                      type="button"
                      className="dp-card-head clickable"
                      onClick={() =>
                        setColorSections((s) => ({ ...s, light: !s.light }))
                      }
                    >
                      <span className="dp-card-title">Light</span>
                      {colorSections.light ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                    </button>
                    {colorSections.light && (
                      <div className="dp-card-body">{LIGHT_SLIDERS.map(renderSlider)}</div>
                    )}
                  </div>

                  {/* Color Card */}
                  <div className="dp-card">
                    <button
                      type="button"
                      className="dp-card-head clickable"
                      onClick={() =>
                        setColorSections((s) => ({ ...s, color: !s.color }))
                      }
                    >
                      <span className="dp-card-title">Color &amp; White Balance</span>
                      {colorSections.color ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                    </button>
                    {colorSections.color && (
                      <div className="dp-card-body">
                        <div className="dp-row-inline">
                          <select
                            className="dp-select"
                            value={adj.whiteBalance ?? 'as-shot'}
                            onChange={(e) => {
                              const presetId = e.target.value as WhiteBalancePreset;
                              const found = WHITE_BALANCE_PRESETS.find((w) => w.id === presetId);
                              if (!found) return;
                              onBeginEdit();
                              if (presetId === 'auto' && targetImageLayer?.src) {
                                void loadHtmlImage(targetImageLayer.src).then((img) => {
                                  const autoWb = computeAutoWhiteBalanceFromSource(img);
                                  onPatchAdjustments({
                                    whiteBalance: 'auto',
                                    temperature: autoWb.temperature,
                                    tint: autoWb.tint,
                                  });
                                });
                              } else {
                                onPatchAdjustments({
                                  whiteBalance: presetId,
                                  temperature: found.temp,
                                  tint: found.tint,
                                });
                              }
                            }}
                          >
                            {WHITE_BALANCE_PRESETS.map((w) => (
                              <option key={w.id} value={w.id}>
                                WB: {w.label}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            className={`dp-icon-xs ${activeTool === 'wb-eyedropper' ? 'active' : ''}`}
                            onClick={() =>
                              onSelectTool(
                                activeTool === 'wb-eyedropper' ? 'select' : 'wb-eyedropper',
                              )
                            }
                            title="Sample neutral gray on canvas"
                          >
                            <Pipette size={13} />
                          </button>
                        </div>
                        {COLOR_SLIDERS.map(renderSlider)}
                      </div>
                    )}
                  </div>

                  {/* Tone Curve Card */}
                  <div className="dp-card">
                    <button
                      type="button"
                      className="dp-card-head clickable"
                      onClick={() =>
                        setColorSections((s) => ({ ...s, curves: !s.curves }))
                      }
                    >
                      <span className="dp-card-title">Tone Curve</span>
                      {colorSections.curves ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                    </button>
                    {colorSections.curves && (
                      <div className="dp-card-body">
                        <ToneCurveEditor
                          curve={adj.toneCurve}
                          onBeginEdit={onBeginEdit}
                          onChange={(next: ToneCurveData) =>
                            onChangeAdjustment('toneCurve', next)
                          }
                        />
                      </div>
                    )}
                  </div>

                  {/* Color Grading & HSL Card */}
                  <div className="dp-card">
                    <button
                      type="button"
                      className="dp-card-head clickable"
                      onClick={() =>
                        setColorSections((s) => ({ ...s, grading: !s.grading }))
                      }
                    >
                      <span className="dp-card-title">HSL &amp; Color Grading</span>
                      {colorSections.grading ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                    </button>
                    {colorSections.grading && (
                      <div className="dp-card-body">
                        <div className="dp-hsl-dots">
                          {HSL_CHANNELS.map((ch) => (
                            <button
                              key={ch.id}
                              type="button"
                              className={`dp-hsl-dot ${activeHslChannel === ch.id ? 'active' : ''}`}
                              style={{ background: ch.swatch }}
                              onClick={() => setActiveHslChannel(ch.id)}
                              title={ch.label}
                              aria-label={ch.label}
                            />
                          ))}
                        </div>
                        {(['h', 's', 'l'] as const).map((prop) => {
                          const hslMap = { ...createDefaultHslMixer(), ...(adj.hsl ?? {}) };
                          const val = hslMap[activeHslChannel]?.[prop] ?? 0;
                          const label =
                            prop === 'h' ? 'Hue' : prop === 's' ? 'Saturation' : 'Luminance';
                          return (
                            <div key={prop} className="dp-slider-row">
                              <div className="dp-slider-head">
                                <span className="dp-slider-label">{label}</span>
                                <span className="dp-slider-val mono">{val}</span>
                              </div>
                              <input
                                type="range"
                                min={-100}
                                max={100}
                                value={val}
                                onPointerDown={onBeginEdit}
                                onChange={(e) => {
                                  const nextMap = {
                                    ...createDefaultHslMixer(),
                                    ...(adj.hsl ?? {}),
                                    [activeHslChannel]: {
                                      ...hslMap[activeHslChannel],
                                      [prop]: Number(e.target.value),
                                    },
                                  };
                                  onChangeAdjustment('hsl', nextMap);
                                }}
                                className="dp-range"
                                style={{ '--dp-pct': `${(val + 100) / 2}%` } as React.CSSProperties}
                              />
                            </div>
                          );
                        })}
                        <ColorGradingWheels
                          value={adj.colorGrading}
                          onBeginEdit={onBeginEdit}
                          onChange={(next) => onChangeAdjustment('colorGrading', next)}
                        />
                      </div>
                    )}
                  </div>

                  {/* Effects Card */}
                  <div className="dp-card">
                    <button
                      type="button"
                      className="dp-card-head clickable"
                      onClick={() =>
                        setColorSections((s) => ({ ...s, effects: !s.effects }))
                      }
                    >
                      <span className="dp-card-title">Effects</span>
                      {colorSections.effects ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                    </button>
                    {colorSections.effects && (
                      <div className="dp-card-body">{EFFECTS_SLIDERS.map(renderSlider)}</div>
                    )}
                  </div>

                  {/* Creative Effects Card (Preserved under Color/Edit) */}
                  <div className="dp-card" data-testid="photo-creative-effects-card">
                    <button
                      type="button"
                      className="dp-card-head clickable"
                      onClick={() =>
                        setColorSections((s) => ({ ...s, creative: !s.creative }))
                      }
                    >
                      <span className="dp-card-title">Creative Effects</span>
                      {colorSections.creative ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                    </button>
                    {colorSections.creative && (
                      <div className="dp-card-body">{CREATIVE_SLIDERS.map(renderSlider)}</div>
                    )}
                  </div>

                  {/* Detail Card */}
                  <div className="dp-card">
                    <button
                      type="button"
                      className="dp-card-head clickable"
                      onClick={() =>
                        setColorSections((s) => ({ ...s, detail: !s.detail }))
                      }
                    >
                      <span className="dp-card-title">Detail</span>
                      {colorSections.detail ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                    </button>
                    {colorSections.detail && (
                      <div className="dp-card-body">{DETAIL_SLIDERS.map(renderSlider)}</div>
                    )}
                  </div>
                </div>
              )}

              {/* ---------- MASKS TAB ---------- */}
              {inspectorTab === 'masks' && (
                <div className="dp-cards-stack">
                  {/* Create New Mask Grid */}
                  <div className="dp-card">
                    <div className="dp-card-head">
                      <span className="dp-card-title">Create Mask</span>
                      <button
                        type="button"
                        className={`dp-icon-xs ${showMaskOverlay ? 'active' : ''}`}
                        onClick={onToggleMaskOverlay}
                        title={showMaskOverlay ? 'Hide mask overlay' : 'Show mask overlay'}
                        aria-label="Toggle mask overlay"
                      >
                        {showMaskOverlay ? <Eye size={12} /> : <EyeOff size={12} />}
                      </button>
                    </div>
                    <div className="dp-mask-create-grid">
                      {CREATE_MASK_BUTTONS.map(({ kind, label, Icon }) => (
                        <button
                          key={kind}
                          type="button"
                          className="dp-mask-tile"
                          onClick={() => onCreateMask(kind)}
                          disabled={!targetImageLayer}
                        >
                          <Icon size={13} />
                          <span>{label}</span>
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Nested Layers & Masks Tree */}
                  <div className="dp-card" data-testid="photo-nested-masks-tree">
                    <div className="dp-card-head">
                      <span className="dp-card-title">Layers &amp; Nested Masks</span>
                      <span className="dp-group-count">{layers.length}</span>
                    </div>
                    <div className="dp-layers-tree">
                      {topDownLayers.map((layer) => {
                        const isSel = layer.id === selectedLayerId;
                        const nestedMasks =
                          layer.kind === 'image' ? (layer.localMasks ?? []) : [];
                        return (
                          <div key={layer.id} className="dp-layer-branch">
                            <div
                              className={`dp-layer-row ${isSel ? 'active' : ''}`}
                              onClick={() => onSelectLayer(layer.id)}
                            >
                              <button
                                type="button"
                                className="dp-icon-xs"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onToggleLayerVisibility(layer.id);
                                }}
                                aria-label={layer.visible ? 'Hide layer' : 'Show layer'}
                              >
                                {layer.visible ? <Eye size={11} /> : <EyeOff size={11} />}
                              </button>
                              <span className="dp-layer-name">{layer.name}</span>
                              {layers.length > 1 && (
                                <button
                                  type="button"
                                  className="dp-icon-xs"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onDeleteLayer(layer.id);
                                  }}
                                  aria-label={`Delete ${layer.name}`}
                                >
                                  <Trash2 size={11} />
                                </button>
                              )}
                            </div>

                            {nestedMasks.length > 0 && (
                              <div className="dp-nested-masks">
                                {nestedMasks.map((mask, idx) => {
                                  const isMaskSel = mask.id === activeLocalMask?.id;
                                  return (
                                    <div
                                      key={mask.id}
                                      className={`dp-nested-mask-row ${isMaskSel ? 'active' : ''}`}
                                      onClick={() => onSelectMask(mask.id, layer.id)}
                                    >
                                      <button
                                        type="button"
                                        className="dp-icon-xs"
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          onUpdateMask(
                                            mask.id,
                                            { visible: !mask.visible },
                                            true,
                                            layer.id,
                                          );
                                        }}
                                        aria-label={mask.visible ? 'Hide mask' : 'Show mask'}
                                      >
                                        {mask.visible ? <Eye size={10} /> : <EyeOff size={10} />}
                                      </button>
                                      <span className="dp-nested-mask-name">{mask.name}</span>
                                      <div className="dp-nested-mask-actions">
                                        <button
                                          type="button"
                                          className="dp-icon-xs"
                                          disabled={idx === 0}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            onMoveMaskStep(layer.id, mask.id, -1);
                                          }}
                                          aria-label="Move mask up"
                                        >
                                          <ArrowUp size={10} />
                                        </button>
                                        <button
                                          type="button"
                                          className="dp-icon-xs"
                                          disabled={idx === nestedMasks.length - 1}
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            onMoveMaskStep(layer.id, mask.id, 1);
                                          }}
                                          aria-label="Move mask down"
                                        >
                                          <ArrowDown size={10} />
                                        </button>
                                        <button
                                          type="button"
                                          className="dp-icon-xs"
                                          onClick={(e) => {
                                            e.stopPropagation();
                                            onDeleteMask(mask.id, layer.id);
                                          }}
                                          aria-label={`Delete ${mask.name}`}
                                        >
                                          <Trash2 size={10} />
                                        </button>
                                      </div>
                                    </div>
                                  );
                                })}
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  </div>

                  {/* Active Local Mask Sliders */}
                  {activeLocalMask && (
                    <div className="dp-card">
                      <div className="dp-card-head">
                        <span className="dp-card-title">{activeLocalMask.name}</span>
                        <div className="dp-row-inline">
                          <button
                            type="button"
                            className={`dp-pill-btn ${activeLocalMask.inverted ? 'active' : ''}`}
                            onClick={() =>
                              onUpdateMask(
                                activeLocalMask.id,
                                { inverted: !activeLocalMask.inverted },
                                true,
                              )
                            }
                          >
                            Invert
                          </button>
                          <button
                            type="button"
                            className="dp-icon-xs"
                            onClick={() => onResetMaskAdjustments(activeLocalMask.id)}
                            title="Reset mask sliders"
                          >
                            <RotateCcw size={11} />
                          </button>
                        </div>
                      </div>
                      <div className="dp-card-body">
                        {activeLocalMask.kind === 'brush' && (
                          <div className="dp-slider-row">
                            <div className="dp-slider-head">
                              <span className="dp-slider-label">Brush Radius</span>
                              <span className="dp-slider-val mono">
                                {Math.round(maskBrushRadius * 100)}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0.02}
                              max={0.25}
                              step={0.005}
                              value={maskBrushRadius}
                              onChange={(e) =>
                                onChangeMaskBrushRadius(Number(e.target.value))
                              }
                              className="dp-range"
                              style={
                                {
                                  '--dp-pct': `${((maskBrushRadius - 0.02) / 0.23) * 100}%`,
                                } as React.CSSProperties
                              }
                            />
                          </div>
                        )}
                        {MASK_SLIDERS.map((spec) => {
                          const val = activeLocalMask.adjustments[spec.key] ?? 0;
                          const pct =
                            ((val - spec.min) / Math.max(0.0001, spec.max - spec.min)) * 100;
                          return (
                            <div key={spec.key} className="dp-slider-row">
                              <div className="dp-slider-head">
                                <span className="dp-slider-label">{spec.label}</span>
                                <span className="dp-slider-val mono">
                                  {spec.step && spec.step < 1 ? val.toFixed(2) : Math.round(val)}
                                </span>
                              </div>
                              <input
                                type="range"
                                min={spec.min}
                                max={spec.max}
                                step={spec.step ?? 1}
                                value={val}
                                onPointerDown={onBeginEdit}
                                onChange={(e) =>
                                  onUpdateMaskAdjustment(
                                    activeLocalMask.id,
                                    spec.key,
                                    Number(e.target.value),
                                  )
                                }
                                className="dp-range"
                                style={{ '--dp-pct': `${pct}%` } as React.CSSProperties}
                              />
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  {/* AI Background Remove & Sky Replace */}
                  <div className="dp-card dp-ai-mask-card">
                    <AiMaskSkyControls
                      targetImageLayer={targetImageLayer}
                      skyLayer={skyLayer}
                      activeTool={activeTool}
                      brushSettings={brushSettings}
                      bgRemovalStatus={bgRemovalStatus}
                      skyReplaceStatus={skyReplaceStatus}
                      activeAiBackend={activeAiBackend}
                      transparentBackground={transparentBackground}
                      backgroundColor={backgroundColor}
                      backgroundGradient={backgroundGradient}
                      onRemoveBackground={onRemoveBackground}
                      onReplaceSky={onReplaceSky}
                      onUpdateMask={onUpdateLayerMask}
                      onRemoveMask={onRemoveLayerMask}
                      onSelectMaskTool={(t) => onSelectTool(t)}
                      onBrushSettingsChange={onUpdateBrushSettings}
                      onReplaceBackdrop={onReplaceBackdrop}
                      onSelectSkyPreset={onSelectSkyPreset}
                      onUploadCustomSky={onUploadCustomSky}
                      onPickR2SkyPhoto={onPickR2SkyPhoto}
                      onUpdateSkyConfig={onUpdateSkyConfig}
                      onRemoveSkyLayer={onRemoveSkyLayer}
                    />
                  </div>
                </div>
              )}

              {/* ---------- EXPORT TAB ---------- */}
              {inspectorTab === 'export' && (
                <div className="dp-cards-stack">
                  <div className="dp-card">
                    <div className="dp-card-head">
                      <span className="dp-card-title">Output Format</span>
                    </div>
                    <div className="dp-card-body">
                      <div className="dp-pill-group full">
                        {(
                          [
                            { mime: 'image/png', label: 'PNG' },
                            { mime: 'image/jpeg', label: 'JPEG' },
                            { mime: 'image/webp', label: 'WebP' },
                          ] as const
                        ).map((opt) => (
                          <button
                            key={opt.mime}
                            type="button"
                            className={`dp-pill-btn ${exportMime === opt.mime ? 'active' : ''}`}
                            onClick={() => setExportMime(opt.mime)}
                          >
                            {opt.label}
                          </button>
                        ))}
                      </div>

                      <div className="dp-row-inline">
                        <span className="dp-slider-label">Resolution Scale</span>
                        <div className="dp-pill-group">
                          {([1, 2, 3] as const).map((s) => (
                            <button
                              key={s}
                              type="button"
                              className={`dp-pill-btn ${effectiveScale === s ? 'active' : ''}`}
                              onClick={() => {
                                setExportScale(s);
                                if (upscaleEnabled) setUpscaleScale(s);
                              }}
                            >
                              {s}x
                            </button>
                          ))}
                        </div>
                      </div>

                      {exportMime !== 'image/png' && (
                        <div className="dp-slider-row">
                          <div className="dp-slider-head">
                            <span className="dp-slider-label">Quality</span>
                            <span className="dp-slider-val mono">
                              {Math.round(exportQuality * 100)}%
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0.5}
                            max={1}
                            step={0.01}
                            value={exportQuality}
                            onChange={(e) => onChangeExportQuality(Number(e.target.value))}
                            className="dp-range"
                            style={
                              {
                                '--dp-pct': `${((exportQuality - 0.5) / 0.5) * 100}%`,
                              } as React.CSSProperties
                            }
                          />
                        </div>
                      )}

                      <div className="dp-export-summary-box">
                        <div className="dp-export-summary-row">
                          <span>Dimensions</span>
                          <strong className="mono">
                            {outputWidth} × {outputHeight} px
                          </strong>
                        </div>
                        <div className="dp-export-summary-row">
                          <span>Megapixels</span>
                          <strong className="mono">
                            {formatMegapixels(outputWidth, outputHeight)}
                          </strong>
                        </div>
                        <div className="dp-export-summary-row">
                          <span>Color Profile</span>
                          <strong>sRGB IEC61966-2.1</strong>
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="dp-card">
                    <div className="dp-card-head">
                      <span className="dp-card-title">Project File</span>
                    </div>
                    <div className="dp-card-body">
                      <div className="dp-quick-actions-row">
                        <button type="button" className="dp-secondary-btn" onClick={onSaveJson}>
                          <Save size={12} /> Save JSON
                        </button>
                        <button
                          type="button"
                          className="dp-secondary-btn"
                          onClick={onLoadJsonClick}
                        >
                          <FolderOpen size={12} /> Load JSON
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* PINNED BOTTOM EXPORT FOOTER */}
            <div className="dp-inspector-footer">
              <div className="dp-footer-spec mono">
                Format: {formatLabel} · sRGB · {formatMegapixels(outputWidth, outputHeight)} (
                {effectiveScale}x)
              </div>
              <button
                id="photo-export-btn"
                type="button"
                className="dp-export-primary-btn"
                onClick={() =>
                  onExportImage({
                    mime: exportMime,
                    quality: exportQuality,
                    scale: effectiveScale,
                  })
                }
              >
                <Download size={14} />
                <span>Export Enhanced Image</span>
              </button>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
