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
  Aperture,
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Brush,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Circle,
  ClipboardPaste,
  CloudSun,
  Columns2,
  Copy,
  Cpu,
  Crop,
  Crosshair,
  Download,
  Eye,
  EyeOff,
  FolderOpen,
  Grid3x3,
  Hand,
  Home,
  Image as ImageIcon,
  Layers,
  LayoutGrid,
  Loader2,
  Magnet,
  Maximize2,
  Minimize2,
  Minus,
  MoreHorizontal,
  MousePointerClick,
  PanelRightClose,
  PanelRightOpen,
  Palette,
  Pencil,
  Pipette,
  Plus,
  Redo2,
  RefreshCw,
  RotateCcw,
  Save,
  Scissors,
  Search,
  Settings,
  Shirt,
  Sliders,
  Smile,
  Sparkles,
  SplitSquareHorizontal,
  Square,
  Star,
  Sun,
  Trash2,
  Undo2,
  Upload,
  User,
  Wand2,
  X,
} from 'lucide-react';
import type {
  CanvasExpandPadding,
  CanvasExpandPreset,
} from '../../features/photo/canvasExpand';
import type { AutopilotReport } from '../../features/photo/photoAutopilot';
import {
  createSmallThumbnailUrl,
  revokeManagedBlobUrl,
} from '../../features/photo/batchPhotoMemory';
import { formatByteSize } from '../../features/photo/photoImportDrop';
import {
  scalePhotoAdjustments,
  type SharedColorPreset,
} from '../../lib/colorPresets';
import {
  PHOTO_STARTER_LIBRARY,
  type PhotoLibraryItem,
} from '../../photo/photoLibrary';
import {
  BACKDROP_GRADIENT_PRESETS,
  BACKDROP_SCENIC_PRESETS,
  BACKDROP_SOLID_PRESETS,
  SKY_CATEGORIES,
  type SkyCategory,
} from '../../features/photo/photoBackdropsAndSkies';
import { SKY_PRESETS, type SkyPreset } from '../../utils/photoAiSegmentation';
import {
  computeAutoWhiteBalanceFromSource,
  computeHistogramFromSource,
} from './colorEngine';
import { getColorGradingProcessor, loadHtmlImage } from './renderPipeline';
import { LiveHistogram, ToneCurveEditor } from './ToneCurveEditor';
import { ColorGradingWheels } from './ColorGradingWheels';
import type { KonvaViewportMetrics } from './KonvaStage';
import {
  createDefaultColorGrading,
  createDefaultHslMixer,
  createDefaultToneCurve,
  DEFAULT_ADJUSTMENTS,
  DEFAULT_AI_DENOISE,
  DEFAULT_AUTO_RESTORE,
  DEFAULT_COLORIZE,
  DEFAULT_COPY_SETTINGS_MASK,
  DEFAULT_DEPTH_RELIGHT,
  DEFAULT_FACE_RESTORE,
  DEFAULT_POINT_COLOR,
  DEFAULT_SCRATCH_REPAIR,
  DEFAULT_SKIN_SMOOTH,
  hasActiveLocalMasks,
  HSL_CHANNELS,
  isColorGradingNeutral,
  isNeutralAdjustments,
  isToneCurveNeutral,
  RELIGHT_COLOR_PRESETS,
  WHITE_BALANCE_PRESETS,
  type AiDenoiseState,
  type AutoRestoreState,
  type BackgroundGradientConfig,
  type ColorAdjustments,
  type ColorizeState,
  type CopySettingsMask,
  type CropAspectPreset,
  type CropRect,
  type DepthRelightState,
  type ExportMime,
  type FaceRestoreState,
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
  type PhotoFlag,
  type PhotoLayer,
  type PhotoLocalMask,
  type PhotoMeta,
  type RetouchBrushSettings,
  type RetouchTool,
  type ScratchRepairState,
  type SkinSmoothConfig,
  type SkyLayerConfig,
  type ToneCurveData,
  type WhiteBalancePreset,
} from './types';

export type DesktopTopMode = 'library' | 'enhance' | 'color' | 'export';
export type DesktopLeftFlyout =
  | 'ai'
  | 'light-color'
  | 'effects-detail'
  | 'presets'
  | 'layers'
  | 'crop'
  | 'heal'
  | 'skin-smooth'
  | 'clone'
  | null;
export type DesktopCompareMode = 'single' | 'split' | 'side-by-side';

function LazyFilmstripThumb({
  thumbUrl,
  sourceFile,
  alt,
}: {
  thumbUrl: string;
  sourceFile?: File;
  alt: string;
}) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const [resolvedUrl, setResolvedUrl] = useState<string>(thumbUrl);
  const [imgFailed, setImgFailed] = useState(false);
  const ownedBlobRef = useRef<string | null>(null);

  useEffect(() => {
    setImgFailed(false);
    if (thumbUrl) {
      setResolvedUrl(thumbUrl);
      return;
    }
    if (!sourceFile) {
      setResolvedUrl('');
      return;
    }

    let cancelled = false;
    const node = wrapRef.current;

    const generate = () => {
      void createSmallThumbnailUrl(sourceFile, 240)
        .then(({ thumbUrl: nextUrl }) => {
          if (cancelled) {
            revokeManagedBlobUrl(nextUrl);
            return;
          }
          if (ownedBlobRef.current) revokeManagedBlobUrl(ownedBlobRef.current);
          ownedBlobRef.current = nextUrl;
          setImgFailed(false);
          setResolvedUrl(nextUrl);
        })
        .catch(() => {
          if (!cancelled) setImgFailed(true);
        });
    };

    if (typeof IntersectionObserver !== 'undefined' && node) {
      const obs = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            obs.disconnect();
            generate();
          }
        },
        { rootMargin: '240px' },
      );
      obs.observe(node);
      return () => {
        cancelled = true;
        obs.disconnect();
      };
    }

    generate();
    return () => {
      cancelled = true;
    };
  }, [thumbUrl, sourceFile]);

  useEffect(() => {
    return () => {
      if (ownedBlobRef.current) {
        revokeManagedBlobUrl(ownedBlobRef.current);
        ownedBlobRef.current = null;
      }
    };
  }, []);

  return (
    <div
      ref={wrapRef}
      className="dp-film-thumb-inner"
      title={alt}
      aria-label={alt}
      style={{ width: '100%', height: '100%' }}
    >
      {resolvedUrl && !imgFailed ? (
        <img
          src={resolvedUrl}
          alt=""
          crossOrigin={/^https?:\/\//i.test(resolvedUrl) ? 'anonymous' : undefined}
          loading="lazy"
          decoding="async"
          className="dp-film-thumb"
          draggable={false}
          onError={() => setImgFailed(true)}
        />
      ) : (
        <div className="dp-film-thumb-placeholder" aria-hidden="true">
          <ImageIcon size={16} strokeWidth={1.6} />
        </div>
      )}
    </div>
  );
}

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
  originalImageSrc?: string;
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
  onCommitEdit?: () => void;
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
  onSaveCustomPreset?: (input: { name: string; group?: string }) => void;
  onRenameCustomPreset?: (id: string, nextName: string) => void;
  onDeleteCustomPreset: (id: string) => void;

  // Retouch / Skin Smooth / Crop
  activeTool: RetouchTool;
  onSelectTool: (tool: RetouchTool) => void;
  objectRemovalMode?: ObjectRemovalMode;
  objectRemovalOp?: 'add' | 'subtract';
  onChangeObjectRemovalMode?: (mode: ObjectRemovalMode) => void;
  onChangeObjectRemovalOp?: (op: 'add' | 'subtract') => void;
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
  depthRelight?: DepthRelightState;
  depthRelightStatus?: string | null;
  depthRelightBusy?: boolean;
  onToggleDepthRelight?: (enabled: boolean) => void;
  onUpdateDepthRelight?: (patch: Partial<DepthRelightState>) => void;
  onApplyDepthRelight?: () => void;
  onResetDepthRelight?: () => void;
  faceRestore?: FaceRestoreState;
  faceRestoreStatus?: string | null;
  faceRestoreBusy?: boolean;
  onToggleFaceRestore?: (enabled: boolean) => void;
  onUpdateFaceRestore?: (patch: Partial<FaceRestoreState>) => void;
  onApplyFaceRestore?: () => void;
  onResetFaceRestore?: () => void;
  aiDenoise?: AiDenoiseState;
  aiDenoiseStatus?: string | null;
  aiDenoiseBusy?: boolean;
  onToggleAiDenoise?: (enabled: boolean) => void;
  onUpdateAiDenoise?: (patch: Partial<AiDenoiseState>) => void;
  onApplyAiDenoise?: () => void;
  onResetAiDenoise?: () => void;
  onCancelAiDenoise?: () => void;
  upscaleScale?: 2 | 4;
  upscaleStatus?: string | null;
  upscaleBusy?: boolean;
  onChangeUpscaleScale?: (scale: 2 | 4) => void;
  onRunUpscale?: (scale?: 2 | 4) => void;
  onCancelUpscale?: () => void;
  colorize?: ColorizeState;
  colorizeStatus?: string | null;
  colorizeBusy?: boolean;
  onToggleColorize?: (enabled: boolean) => void;
  onUpdateColorize?: (patch: Partial<ColorizeState>) => void;
  onApplyColorize?: () => void;
  onResetColorize?: () => void;
  onCancelColorize?: () => void;
  scratchRepair?: ScratchRepairState;
  scratchRepairStatus?: string | null;
  scratchRepairBusy?: boolean;
  onToggleScratchRepair?: (enabled: boolean) => void;
  onUpdateScratchRepair?: (patch: Partial<ScratchRepairState>) => void;
  onApplyScratchRepair?: () => void;
  onResetScratchRepair?: () => void;
  onCancelScratchRepair?: () => void;
  autoRestore?: AutoRestoreState;
  autoRestoreStatus?: string | null;
  autoRestoreBusy?: boolean;
  onUpdateAutoRestore?: (patch: Partial<AutoRestoreState>) => void;
  onRunAutoRestore?: () => void;
  onCancelAutoRestore?: () => void;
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
  maskOverlayStyle?: 'rubylith' | 'bw';
  onChangeMaskOverlayStyle?: (style: 'rubylith' | 'bw') => void;
  colorSampleMode?: 'add' | 'subtract';
  onChangeColorSampleMode?: (mode: 'add' | 'subtract') => void;
  maskBrushRadius: number;
  bgRemovalStatus: string | null;
  skyReplaceStatus: string | null;
  partMaskStatus?: string | null;
  activeAiBackend: string | null;
  onSelectMask: (id: string, layerId?: string) => void;
  onToggleMaskOverlay: () => void;
  onSetMaskOverlay?: (visible: boolean) => void;
  onMaskSliderDragChange?: (dragging: boolean) => void;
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
  onSetPhotoFlag?: (id: string, flag: PhotoFlag) => void;
  autoAdvance?: boolean;
  onToggleAutoAdvance?: () => void;
  onVisiblePhotoIdsChange?: (ids: string[]) => void;
  hasCopiedEdits?: boolean;
  onCopySettings?: (mask?: CopySettingsMask) => void;
  onPasteSettings?: () => void;
  onSyncSettingsToPhotos?: (targetIds: string[]) => void;
  onAutoLevelHorizon?: () => void;
  onClearLocalCatalog?: () => void;
  onImportImageClick: () => void;
  onImportFilmstripClick: () => void;
  filmstripOpenSignal?: number;
  importProgress?: { done: number; total: number } | null;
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

const GEOMETRY_SLIDERS: SliderSpec[] = [
  { key: 'perspectiveV', label: 'Vertical Perspective', min: -100, max: 100 },
  { key: 'perspectiveH', label: 'Horizontal Perspective', min: -100, max: 100 },
];

const OPTICS_SLIDERS: SliderSpec[] = [
  { key: 'lensDistortion', label: 'Lens Distortion', min: -100, max: 100 },
  { key: 'vignette', label: 'Lens Vignette', min: -100, max: 100 },
  { key: 'defringe', label: 'Defringe (CA)', min: 0, max: 100 },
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
  { kind: 'object', label: 'Object', Icon: MousePointerClick },
  { kind: 'face', label: 'Face', Icon: Smile },
  { kind: 'eyes', label: 'Eyes', Icon: Eye },
  { kind: 'skin-body', label: 'Skin / Body', Icon: User },
  { kind: 'hair', label: 'Hair', Icon: Sparkles },
  { kind: 'clothes', label: 'Clothes', Icon: Shirt },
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
  onChangeProjectName,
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
  onToggleBefore,
  viewportMetrics,
  onSetZoomPreset,
  snapEnabled,
  showGrid,
  onToggleSnap,
  onToggleGrid,
  layers,
  selectedLayerId,
  targetImageLayer,
  originalImageSrc,
  skyLayer,
  transparentBackground,
  backgroundColor,
  backgroundGradient,
  onSelectLayer,
  onToggleLayerVisibility,
  onDeleteLayer,
  colorPresets,
  onBeginEdit,
  onCommitEdit,
  onChangeAdjustment,
  onPatchAdjustments,
  onAutoFix,
  onResetAdjustments,
  onApplyColorPreset,
  onHoverColorPreset,
  onChangeLutIntensity,
  onClearActiveLut,
  onImportCubeFile,
  onSaveCustomPreset,
  onRenameCustomPreset,
  onDeleteCustomPreset,
  activeTool,
  onSelectTool,
  objectRemovalMode = 'brush',
  objectRemovalOp = 'add',
  onChangeObjectRemovalMode,
  onChangeObjectRemovalOp,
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
  depthRelight = DEFAULT_DEPTH_RELIGHT,
  depthRelightStatus = null,
  depthRelightBusy = false,
  onToggleDepthRelight,
  onUpdateDepthRelight,
  onApplyDepthRelight,
  onResetDepthRelight,
  faceRestore = DEFAULT_FACE_RESTORE,
  faceRestoreStatus = null,
  faceRestoreBusy = false,
  onToggleFaceRestore,
  onUpdateFaceRestore,
  onApplyFaceRestore,
  onResetFaceRestore,
  aiDenoise = DEFAULT_AI_DENOISE,
  aiDenoiseStatus = null,
  aiDenoiseBusy = false,
  onToggleAiDenoise,
  onUpdateAiDenoise,
  onApplyAiDenoise,
  onResetAiDenoise,
  onCancelAiDenoise,
  upscaleScale: aiUpscaleScale = 2,
  upscaleStatus = null,
  upscaleBusy = false,
  onChangeUpscaleScale,
  onRunUpscale,
  onCancelUpscale,
  colorize = DEFAULT_COLORIZE,
  colorizeStatus = null,
  colorizeBusy = false,
  onToggleColorize,
  onUpdateColorize,
  onApplyColorize,
  onResetColorize,
  onCancelColorize,
  scratchRepair = DEFAULT_SCRATCH_REPAIR,
  scratchRepairStatus = null,
  scratchRepairBusy = false,
  onToggleScratchRepair,
  onUpdateScratchRepair,
  onApplyScratchRepair,
  onResetScratchRepair,
  onCancelScratchRepair,
  autoRestore = DEFAULT_AUTO_RESTORE,
  autoRestoreStatus = null,
  autoRestoreBusy = false,
  onUpdateAutoRestore,
  onRunAutoRestore,
  onCancelAutoRestore,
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
  maskOverlayStyle = 'rubylith',
  onChangeMaskOverlayStyle,
  colorSampleMode = 'add',
  onChangeColorSampleMode,
  maskBrushRadius,
  bgRemovalStatus,
  skyReplaceStatus,
  partMaskStatus = null,
  activeAiBackend,
  onSelectMask,
  onToggleMaskOverlay,
  onSetMaskOverlay,
  onMaskSliderDragChange,
  onCreateMask,
  onUpdateMask,
  onUpdateMaskAdjustment,
  onResetMaskAdjustments,
  onDeleteMask,
  onMoveMaskStep,
  onChangeMaskBrushRadius,
  onRemoveBackground,
  onReplaceSky,
  onRemoveLayerMask,
  onReplaceBackdrop,
  onSelectSkyPreset,
  onUploadCustomSky,
  onRemoveSkyLayer,
  libraryViewMode,
  onChangeLibraryViewMode,
  projectPhotos,
  activePhotoId,
  photoMetaMap,
  onSelectProjectPhoto,
  onSelectStockPhoto,
  onSetPhotoRating,
  onSetPhotoFlag,
  autoAdvance = false,
  onToggleAutoAdvance,
  onVisiblePhotoIdsChange,
  hasCopiedEdits = false,
  onCopySettings,
  onPasteSettings,
  onSyncSettingsToPhotos,
  onAutoLevelHorizon,
  onClearLocalCatalog,
  onImportImageClick,
  onImportFilmstripClick,
  filmstripOpenSignal = 0,
  importProgress = null,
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
  const [leftFlyout, setLeftFlyout] = useState<DesktopLeftFlyout>(null);
  const [leftLibraryCollapsed, setLeftLibraryCollapsed] = useState(false);
  const [libraryFilter, setLibraryFilter] = useState<
    'all' | 'uploaded' | 'edited' | 'picks' | 'rejected' | 'rated' | 'unrated'
  >('all');
  const [selectedPhotoIds, setSelectedPhotoIds] = useState<Set<string>>(() => new Set());
  const lastClickedPhotoIdRef = useRef<string | null>(null);
  const [copyPopoverOpen, setCopyPopoverOpen] = useState(false);
  const [copyMask, setCopyMask] = useState<CopySettingsMask>(() => ({
    ...DEFAULT_COPY_SETTINGS_MASK,
  }));
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [filmstripOpen, setFilmstripOpen] = useState(false);

  useEffect(() => {
    if (filmstripOpenSignal > 0) {
      setFilmstripOpen(true);
    }
  }, [filmstripOpenSignal]);
  const [compareMode, setCompareMode] = useState<DesktopCompareMode>('single');
  const [splitPercent, setSplitPercent] = useState<number>(50);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [exportPopoverOpen, setExportPopoverOpen] = useState(false);

  // Auto-hide red Rubylith overlay whenever switching away from the Masking flyout
  const prevFlyoutRef = useRef<DesktopLeftFlyout>(null);
  useEffect(() => {
    if (prevFlyoutRef.current === 'layers' && leftFlyout !== 'layers') {
      onSetMaskOverlay?.(false);
    }
    prevFlyoutRef.current = leftFlyout;
  }, [leftFlyout, onSetMaskOverlay]);

  const handleMaskSliderPointerDown = useCallback(() => {
    onBeginEdit();
    onMaskSliderDragChange?.(true);
  }, [onBeginEdit, onMaskSliderDragChange]);

  const handleMaskSliderPointerUp = useCallback(() => {
    onMaskSliderDragChange?.(false);
  }, [onMaskSliderDragChange]);

  // Topaz right sidebar inline switch-row expansion states
  const [upscaleRowOpen, setUpscaleRowOpen] = useState(false);
  const [colorizeRowOpen, setColorizeRowOpen] = useState(false);
  const [scratchRowOpen, setScratchRowOpen] = useState(false);
  const [autoRestoreRowOpen, setAutoRestoreRowOpen] = useState(false);
  const [bgRemoveRowOpen, setBgRemoveRowOpen] = useState(false);
  const [skyReplaceRowOpen, setSkyReplaceRowOpen] = useState(false);
  const [skyCategory, setSkyCategory] = useState<'all' | SkyCategory>('all');
  const [customBgColor, setCustomBgColor] = useState('#3b82f6');
  const customBgInputRef = useRef<HTMLInputElement | null>(null);
  const customSkyInputRef = useRef<HTMLInputElement | null>(null);

  const filteredSkyPresets = useMemo(
    () =>
      skyCategory === 'all'
        ? SKY_PRESETS
        : SKY_PRESETS.filter((preset) => preset.category === skyCategory),
    [skyCategory],
  );

  const handleCustomBackdropFile = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      const url = URL.createObjectURL(file);
      onReplaceBackdrop('stock', { stockUrl: url, stockTitle: file.name });
    },
    [onReplaceBackdrop],
  );

  const handleCustomSkyFile = useCallback(
    (e: ChangeEvent<HTMLInputElement>) => {
      const file = e.target.files?.[0];
      e.target.value = '';
      if (!file) return;
      onUploadCustomSky(file);
    },
    [onUploadCustomSky],
  );

  const hoverPresetRafRef = useRef<number | null>(null);
  const schedulePresetPreview = useCallback(
    (preset: SharedColorPreset | null) => {
      if (hoverPresetRafRef.current !== null) {
        window.cancelAnimationFrame(hoverPresetRafRef.current);
      }
      hoverPresetRafRef.current = window.requestAnimationFrame(() => {
        hoverPresetRafRef.current = null;
        onHoverColorPreset(preset);
      });
    },
    [onHoverColorPreset],
  );

  useEffect(() => {
    return () => {
      if (hoverPresetRafRef.current !== null) {
        window.cancelAnimationFrame(hoverPresetRafRef.current);
      }
    };
  }, []);

  const handleChangeCompareMode = useCallback(
    (nextMode: DesktopCompareMode) => {
      setCompareMode(nextMode);
      window.requestAnimationFrame(() => {
        onSetZoomPreset('fit');
      });
    },
    [onSetZoomPreset],
  );

  const [renamingMaskId, setRenamingMaskId] = useState<string | null>(null);
  const [renamingMaskValue, setRenamingMaskValue] = useState('');

  // Left flyout accordion states
  const [presetTab, setPresetTab] = useState<'recommended' | 'premium' | 'yours'>('recommended');
  const [presetMenuOpen, setPresetMenuOpen] = useState(false);
  const [presetSortAz, setPresetSortAz] = useState(false);
  const [presetSearchOpen, setPresetSearchOpen] = useState(false);
  const [presetSearch, setPresetSearch] = useState('');
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({
    'my-presets': true,
    portrait: true,
    landscape: true,
    film: true,
    street: true,
    bw: true,
  });
  const [savePresetOpen, setSavePresetOpen] = useState(false);
  const [savePresetName, setSavePresetName] = useState('');
  const [savePresetGroup, setSavePresetGroup] = useState('User Presets');
  const [renamingPresetId, setRenamingPresetId] = useState<string | null>(null);
  const [renamingPresetName, setRenamingPresetName] = useState('');

  // Right / Left Lightroom Edit accordion states
  const [colorSections, setColorSections] = useState({
    light: true,
    color: true,
    mixer: true,
    pointColor: true,
    curves: false,
    grading: false,
    effects: false,
    creative: false,
    detail: false,
  });
  const [activeHslChannel, setActiveHslChannel] = useState<HslChannel>('green');
  const [mixerMode, setMixerMode] = useState<'color' | 'hue' | 'saturation' | 'luminance'>('color');
  type RightEditSectionId =
    | 'light'
    | 'curves'
    | 'color'
    | 'grading'
    | 'effects'
    | 'creative'
    | 'detail';
  const [mutedSections, setMutedSections] = useState<Record<RightEditSectionId, boolean>>({
    light: false,
    curves: false,
    color: false,
    grading: false,
    effects: false,
    creative: false,
    detail: false,
  });
  const sectionBackupsRef = useRef<Partial<Record<RightEditSectionId, Partial<ColorAdjustments>>>>(
    {},
  );
  const [mixerMuted, setMixerMuted] = useState(false);
  const mixerBackupRef = useRef<ColorAdjustments['hsl'] | null>(null);

  // Top-bar Export popover state
  const [exportMime, setExportMime] = useState<ExportMime>('image/png');
  const [exportScale, setExportScale] = useState<1 | 2 | 3>(1);

  // Live preset thumbnails
  const [presetThumbs, setPresetThumbs] = useState<Record<string, string>>({});
  const cubeInputRef = useRef<HTMLInputElement | null>(null);
  const filmstripTrackRef = useRef<HTMLDivElement | null>(null);
  const splitDragRef = useRef(false);

  const toggleLeftFlyout = useCallback((kind: Exclude<DesktopLeftFlyout, null>) => {
    setLeftFlyout((cur) => (cur === kind ? null : kind));
  }, []);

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

  const isSectionModified = useCallback(
    (sectionId: RightEditSectionId): boolean => {
      switch (sectionId) {
        case 'light':
          return LIGHT_SLIDERS.some(
            (s) => (adj[s.key] as number | undefined) !== (s.defaultVal ?? 0),
          );
        case 'curves':
          return !isToneCurveNeutral(adj.toneCurve);
        case 'color':
          return (
            adj.temperature !== 0 ||
            adj.tint !== 0 ||
            adj.vibrance !== 0 ||
            adj.saturation !== 0
          );
        case 'grading':
          return !isColorGradingNeutral(adj.colorGrading);
        case 'effects':
          return EFFECTS_SLIDERS.some(
            (s) => (adj[s.key] as number | undefined) !== (s.defaultVal ?? 0),
          );
        case 'creative':
          return CREATIVE_SLIDERS.some(
            (s) => (adj[s.key] as number | undefined) !== (s.defaultVal ?? 0),
          );
        case 'detail':
          return DETAIL_SLIDERS.some(
            (s) =>
              (adj[s.key] as number | undefined) !==
              (s.defaultVal ?? (DEFAULT_ADJUSTMENTS[s.key] as number | undefined) ?? 0),
          );
      }
    },
    [adj],
  );

  const toggleSectionMute = useCallback(
    (sectionId: RightEditSectionId) => {
      onBeginEdit();
      const currentlyMuted = mutedSections[sectionId];
      if (!currentlyMuted) {
        const backup: Partial<ColorAdjustments> = {};
        const resetPatch: Partial<ColorAdjustments> = {};

        if (sectionId === 'light') {
          for (const s of LIGHT_SLIDERS) {
            (backup as Record<string, unknown>)[s.key] = adj[s.key];
            (resetPatch as Record<string, unknown>)[s.key] = s.defaultVal ?? 0;
          }
        } else if (sectionId === 'curves') {
          backup.toneCurve = adj.toneCurve
            ? (JSON.parse(JSON.stringify(adj.toneCurve)) as ToneCurveData)
            : createDefaultToneCurve();
          resetPatch.toneCurve = createDefaultToneCurve();
        } else if (sectionId === 'color') {
          backup.temperature = adj.temperature;
          backup.tint = adj.tint;
          backup.vibrance = adj.vibrance;
          backup.saturation = adj.saturation;
          resetPatch.temperature = 0;
          resetPatch.tint = 0;
          resetPatch.vibrance = 0;
          resetPatch.saturation = 0;
        } else if (sectionId === 'grading') {
          backup.colorGrading = adj.colorGrading
            ? JSON.parse(JSON.stringify(adj.colorGrading))
            : createDefaultColorGrading();
          resetPatch.colorGrading = createDefaultColorGrading();
        } else if (sectionId === 'effects') {
          for (const s of EFFECTS_SLIDERS) {
            (backup as Record<string, unknown>)[s.key] = adj[s.key];
            (resetPatch as Record<string, unknown>)[s.key] = s.defaultVal ?? 0;
          }
        } else if (sectionId === 'creative') {
          for (const s of CREATIVE_SLIDERS) {
            (backup as Record<string, unknown>)[s.key] = adj[s.key];
            (resetPatch as Record<string, unknown>)[s.key] = s.defaultVal ?? 0;
          }
        } else if (sectionId === 'detail') {
          for (const s of DETAIL_SLIDERS) {
            (backup as Record<string, unknown>)[s.key] = adj[s.key];
            (resetPatch as Record<string, unknown>)[s.key] =
              s.defaultVal ?? DEFAULT_ADJUSTMENTS[s.key] ?? 0;
          }
        }

        sectionBackupsRef.current[sectionId] = backup;
        onPatchAdjustments(resetPatch);
        setMutedSections((prev) => ({ ...prev, [sectionId]: true }));
      } else {
        const restore = sectionBackupsRef.current[sectionId];
        if (restore) {
          onPatchAdjustments(restore);
        }
        setMutedSections((prev) => ({ ...prev, [sectionId]: false }));
      }
      onCommitEdit?.();
    },
    [adj, mutedSections, onBeginEdit, onCommitEdit, onPatchAdjustments],
  );

  const renderLrSectionHeader = (id: RightEditSectionId, label: string) => {
    const isOpen = colorSections[id];
    const isMuted = mutedSections[id];
    const hasEdits = isSectionModified(id);
    return (
      <div
        className="lr-accordion-header"
        role="button"
        tabIndex={0}
        aria-expanded={isOpen}
        onClick={() => setColorSections((s) => ({ ...s, [id]: !s[id] }))}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setColorSections((s) => ({ ...s, [id]: !s[id] }));
          }
        }}
      >
        <span className="lr-accordion-toggle">
          {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          <span>{label}</span>
        </span>
        <button
          type="button"
          className={`lr-eye-btn ${hasEdits ? 'has-edits' : ''} ${isMuted ? 'muted' : ''}`}
          title={isMuted ? `Show ${label} adjustments` : `Hide ${label} adjustments`}
          aria-label={isMuted ? `Show ${label} adjustments` : `Hide ${label} adjustments`}
          onClick={(e) => {
            e.stopPropagation();
            toggleSectionMute(id);
          }}
        >
          {isMuted ? <EyeOff size={13} /> : <Eye size={13} />}
        </button>
      </div>
    );
  };

  const skinSmooth: SkinSmoothConfig = useMemo(
    () => ({
      ...DEFAULT_SKIN_SMOOTH,
      ...(targetImageLayer?.skinSmooth ?? {}),
    }),
    [targetImageLayer?.skinSmooth],
  );

  // Live 256-bin RGB + Luminance Histogram (throttled ~70ms + rAF for smooth slider drags)
  const [liveHistogram, setLiveHistogram] = useState<HistogramData | null>(null);
  const histSrcImgRef = useRef<{ src: string; img: HTMLImageElement } | null>(null);
  const histThumbCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const histGradedCanvasRef = useRef<HTMLCanvasElement | null>(null);

  const histAdjKey = useMemo(() => JSON.stringify(adj), [adj]);
  const histLutKey = targetImageLayer?.activeLut
    ? `${targetImageLayer.activeLut.id}:${targetImageLayer.activeLut.intensity}`
    : 'none';
  const histMasksKey = useMemo(
    () => (targetImageLayer?.localMasks ? JSON.stringify(targetImageLayer.localMasks) : 'none'),
    [targetImageLayer?.localMasks],
  );
  const effectiveShowBefore = showBefore || pressHoldBefore;

  useEffect(() => {
    const src = targetImageLayer?.src;
    if (!src) {
      setLiveHistogram(null);
      return;
    }

    let cancelled = false;
    let rafId = 0;

    const computeFromImg = (img: HTMLImageElement) => {
      if (cancelled) return;
      const sw = Math.min(180, Math.max(32, img.naturalWidth || img.width));
      const sh = Math.min(180, Math.max(32, img.naturalHeight || img.height));
      if (!histThumbCanvasRef.current) {
        histThumbCanvasRef.current = document.createElement('canvas');
      }
      const thumb = histThumbCanvasRef.current;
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
        !effectiveShowBefore && (!isNeutralAdjustments(adj) || hasLut || hasMasks);

      if (needsGrade) {
        if (!histGradedCanvasRef.current) {
          histGradedCanvasRef.current = document.createElement('canvas');
        }
        const processor = getColorGradingProcessor();
        const graded = processor.process(
          thumb,
          adj,
          histGradedCanvasRef.current,
          targetImageLayer.activeLut,
          targetImageLayer.localMasks,
        );
        setLiveHistogram(computeHistogramFromSource(graded));
      } else {
        setLiveHistogram(computeHistogramFromSource(thumb));
      }
    };

    const run = () => {
      if (cancelled) return;
      const cached = histSrcImgRef.current;
      if (cached && cached.src === src) {
        rafId = window.requestAnimationFrame(() => computeFromImg(cached.img));
        return;
      }
      loadHtmlImage(src)
        .then((img) => {
          if (cancelled) return;
          histSrcImgRef.current = { src, img };
          rafId = window.requestAnimationFrame(() => computeFromImg(img));
        })
        .catch(() => {
          if (!cancelled) setLiveHistogram(null);
        });
    };

    const timer = window.setTimeout(run, 70);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetImageLayer?.src, histAdjKey, histLutKey, histMasksKey, effectiveShowBefore]);

  // Live-only Preset thumbnails generated from the active photo
  useEffect(() => {
    if (!targetImageLayer?.src) {
      setPresetThumbs({});
      return;
    }
    let cancelled = false;
    const TW = 112;
    const TH = 112;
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
            next[preset.id] = graded.toDataURL('image/jpeg', 0.82);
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

  // Group presets by Lightroom tabs: Recommended | Premium | Yours
  const presetGroups = useMemo(() => {
    const q = presetSearch.trim().toLowerCase();
    const filtered = q
      ? colorPresets.filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            p.description.toLowerCase().includes(q) ||
            p.category.toLowerCase().includes(q) ||
            (p.group?.toLowerCase().includes(q) ?? false),
        )
      : colorPresets;

    const maybeSort = (list: SharedColorPreset[]) =>
      presetSortAz ? [...list].sort((a, b) => a.name.localeCompare(b.name)) : list;

    const userItems = maybeSort(
      filtered.filter((p) => p.category === 'custom' || p.category === 'lut' || !p.isBuiltIn),
    );
    const portraitItems = maybeSort(
      filtered.filter(
        (p) => p.isBuiltIn && (p.category === 'portrait' || p.category === 'editorial'),
      ),
    );
    const landscapeItems = maybeSort(
      filtered.filter((p) => p.isBuiltIn && p.category === 'landscape'),
    );
    const filmItems = maybeSort(
      filtered.filter((p) => p.isBuiltIn && (p.category === 'film' || p.category === 'cinematic')),
    );
    const streetItems = maybeSort(
      filtered.filter((p) => p.isBuiltIn && p.category === 'street'),
    );
    const bwItems = maybeSort(filtered.filter((p) => p.isBuiltIn && p.category === 'bw'));

    if (presetTab === 'yours') {
      return [{ id: 'my-presets', label: 'User Presets', items: userItems }];
    }
    if (presetTab === 'premium') {
      return [
        { id: 'film', label: 'Film & Cinematic', items: filmItems },
        { id: 'street', label: 'Street & Night', items: streetItems },
      ];
    }
    return [
      { id: 'portrait', label: 'Portrait', items: portraitItems },
      { id: 'landscape', label: 'Landscape & Travel', items: landscapeItems },
      { id: 'bw', label: 'Black & White', items: bwItems },
    ];
  }, [colorPresets, presetSearch, presetTab, presetSortAz]);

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

  const activePhotoEditSummary = useMemo(() => {
    const parts: string[] = [];
    const maskCount = targetImageLayer?.localMasks?.length ?? 0;
    if (maskCount > 0) {
      parts.push(`${maskCount} ${maskCount === 1 ? 'Mask' : 'Masks'}`);
    }
    const adj = targetImageLayer?.adjustments
      ? { ...DEFAULT_ADJUSTMENTS, ...targetImageLayer.adjustments }
      : DEFAULT_ADJUSTMENTS;
    const hasLightEdit =
      adj.exposure !== 0 ||
      adj.contrast !== 0 ||
      adj.highlights !== 0 ||
      adj.shadows !== 0 ||
      adj.whites !== 0 ||
      adj.blacks !== 0 ||
      adj.temperature !== 0 ||
      adj.tint !== 0 ||
      adj.vibrance !== 0 ||
      adj.saturation !== 0;
    if (hasLightEdit) parts.push('Light Edited');
    if (targetImageLayer?.activeLut) parts.push('Preset');
    if (targetImageLayer?.mask?.enabled) parts.push('BG Cutout');
    if (skyLayer) parts.push('Sky');
    return {
      isEdited: parts.length > 0,
      label: parts.length > 0 ? parts.join(' · ') : 'Original',
    };
  }, [targetImageLayer, skyLayer]);

  const libraryStats = useMemo(() => {
    let uploaded = 0;
    let edited = 0;
    let picks = 0;
    let rejected = 0;
    let rated = 0;
    let unrated = 0;
    let totalBytes = 0;

    for (const entry of filmstripEntries) {
      if (entry.source === 'imported') {
        uploaded += 1;
        totalBytes += entry.projectItem?.sourceFile?.size ?? 0;
      }
      const isEntryEdited =
        entry.edited || (entry.id === activePhotoId && activePhotoEditSummary.isEdited);
      if (isEntryEdited) edited += 1;
      const meta = photoMetaMap[entry.id];
      if (meta?.flag === 'pick') picks += 1;
      if (meta?.flag === 'reject') rejected += 1;
      if ((meta?.rating ?? 0) > 0) rated += 1;
      else unrated += 1;
    }

    return {
      all: filmstripEntries.length,
      uploaded,
      edited,
      picks,
      rejected,
      rated,
      unrated,
      totalBytes,
    };
  }, [filmstripEntries, activePhotoId, activePhotoEditSummary.isEdited, photoMetaMap]);

  const visibleFilmstripEntries = useMemo(() => {
    if (libraryFilter === 'all') return filmstripEntries;
    return filmstripEntries.filter((entry) => {
      if (libraryFilter === 'uploaded') return entry.source === 'imported';
      if (libraryFilter === 'edited') {
        return entry.edited || (entry.id === activePhotoId && activePhotoEditSummary.isEdited);
      }
      const meta = photoMetaMap[entry.id];
      if (libraryFilter === 'picks') return meta?.flag === 'pick';
      if (libraryFilter === 'rejected') return meta?.flag === 'reject';
      if (libraryFilter === 'rated') return (meta?.rating ?? 0) > 0;
      if (libraryFilter === 'unrated') return (meta?.rating ?? 0) === 0;
      return true;
    });
  }, [filmstripEntries, libraryFilter, activePhotoId, activePhotoEditSummary.isEdited, photoMetaMap]);

  useEffect(() => {
    onVisiblePhotoIdsChange?.(visibleFilmstripEntries.map((e) => e.id));
  }, [visibleFilmstripEntries, onVisiblePhotoIdsChange]);

  const activePhotoInfo = useMemo(() => {
    const activeEntry = filmstripEntries.find((e) => e.id === activePhotoId);
    const sourceFile = activeEntry?.projectItem?.sourceFile;
    const filename = sourceFile?.name || activeEntry?.title || projectName || 'Untitled Photo';
    const fileSize = sourceFile?.size ? formatByteSize(sourceFile.size) : null;
    const extMatch = filename.match(/\.([a-z0-9]+)$/i);
    const formatLabel = extMatch
      ? extMatch[1].toUpperCase().replace('JPEG', 'JPG')
      : sourceFile?.type?.startsWith('image/')
        ? sourceFile.type.replace('image/', '').toUpperCase().replace('JPEG', 'JPG')
        : 'JPG';
    return {
      filename,
      fileSize,
      formatLabel,
    };
  }, [filmstripEntries, activePhotoId, projectName]);

  // Sync top mode with Left Photoshop flyout vs. Right Topaz AI sidebar
  const handleSelectTopMode = useCallback(
    (mode: DesktopTopMode) => {
      if (mode === 'export') {
        setExportPopoverOpen((v) => !v);
        return;
      }
      setExportPopoverOpen(false);
      setTopMode(mode);
      if (mode === 'library') {
        onSetMaskOverlay?.(false);
        onChangeLibraryViewMode(libraryViewMode === 'grid' ? 'filmstrip' : 'grid');
      } else {
        if (libraryViewMode !== 'filmstrip') onChangeLibraryViewMode('filmstrip');
        onSetMaskOverlay?.(false);
        if (mode === 'enhance') {
          setLeftFlyout('ai');
        } else if (mode === 'color') {
          setLeftFlyout(null);
          setRightCollapsed(false);
        }
      }
    },
    [libraryViewMode, onChangeLibraryViewMode, onSetMaskOverlay],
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

  const outputWidth = docWidth * exportScale;
  const outputHeight = docHeight * exportScale;
  const formatLabel =
    exportMime === 'image/jpeg' ? 'JPEG' : exportMime === 'image/webp' ? 'WebP' : 'PNG';

  const activeLocalMask = useMemo(() => {
    const masks = targetImageLayer?.localMasks ?? [];
    return masks.find((m) => m.id === selectedMaskId) ?? masks[0] ?? null;
  }, [targetImageLayer?.localMasks, selectedMaskId]);

  const topDownLayers = useMemo(() => [...layers].reverse(), [layers]);

  const currentZoomPct = Math.round((viewportMetrics?.zoom ?? 1) * 100);
  const zoomSelectValue: 'fit' | '50' | '100' | '200' = !navViewportRect.canPan
    ? 'fit'
    : Math.abs(currentZoomPct - 50) <= 5
      ? '50'
      : Math.abs(currentZoomPct - 100) <= 5
        ? '100'
        : Math.abs(currentZoomPct - 200) <= 10
          ? '200'
          : 'fit';
  const handleZoomSelectChange = (preset: 'fit' | '50' | '100' | '200') => {
    if (preset === 'fit') onSetZoomPreset('fit');
    else if (preset === '50') onSetZoomPreset(0.5);
    else if (preset === '100') onSetZoomPreset(1);
    else onSetZoomPreset(2);
  };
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
      {/* TOP APP BAR (46px Obsidian 3-Zone Bar Matching /design)      */}
      {/* ============================================================ */}
      {!isFullScreen && (
        <header className="dp-topbar" aria-label="Gleedwave Photo Top Bar">
          {/* LEFT: Studio Home + Compact Workspace Mode Switcher */}
          <div className="dp-top-left">
            <button
              id="photo-home-btn"
              type="button"
              className="dp-obsidian-btn"
              onClick={onNavigateHome}
              title="Return to Gleedwave Studio Home (H)"
              aria-label="Studio Home"
            >
              <Home size={13} />
              <span className="dp-home-label">Studio Home</span>
            </button>

            <nav className="dp-mode-tabs" role="tablist" aria-label="Photo Workspace Modes">
              {(
                [
                  { id: 'library', label: 'Library', Icon: LayoutGrid },
                  { id: 'color', label: 'Edit', Icon: Sliders },
                  { id: 'enhance', label: 'AI Tools', Icon: Sparkles },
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

          {/* CENTER: Inline-Editable Title, Undo/Redo, Zoom Select, Dimensions, Save Badge */}
          <div className="dp-top-center">
            <input
              id="project-name-photo"
              type="text"
              className="dp-title-input"
              value={projectName}
              onChange={(e) => onChangeProjectName(e.target.value)}
              aria-label="Photo name"
              placeholder="Untitled Photo"
            />

            <div className="dp-undo-cluster" role="group" aria-label="History">
              <button
                id="photo-undo-btn"
                type="button"
                className="dp-top-icon-btn"
                onClick={onUndo}
                disabled={!canUndo}
                title="Undo (Cmd/Ctrl+Z)"
                aria-label="Undo"
              >
                <Undo2 size={14} />
              </button>
              <button
                id="photo-redo-btn"
                type="button"
                className="dp-top-icon-btn"
                onClick={onRedo}
                disabled={!canRedo}
                title="Redo (Cmd/Ctrl+Shift+Z)"
                aria-label="Redo"
              >
                <Redo2 size={14} />
              </button>
            </div>

            <select
              id="photo-zoom-select"
              aria-label="Photo Zoom"
              className="dp-zoom-select"
              value={zoomSelectValue}
              onChange={(e) =>
                handleZoomSelectChange(e.target.value as 'fit' | '50' | '100' | '200')
              }
            >
              <option value="fit">Fit</option>
              <option value="50">50%</option>
              <option value="100">100%</option>
              <option value="200">200%</option>
            </select>

            <span className="dp-dim-pill" title="Document dimensions">
              <span className="dp-dim-label">{formatMegapixels(docWidth, docHeight)}</span>
              <span className="dp-dim-val mono">
                {docWidth}×{docHeight}
              </span>
            </span>

            {saveStatus === 'saving' && (
              <span className="dp-save-badge">
                <Loader2 size={11} className="spin" /> Saving…
              </span>
            )}
            {saveStatus === 'saved' && (
              <span className="dp-save-badge saved">
                <Check size={11} /> Saved
              </span>
            )}
          </div>

          {/* RIGHT: Engine Pill, Import, Inspector Toggle, Full Screen, Primary Export Button */}
          <div className="dp-top-right">
            <span
              className={`dp-engine-pill ${clientComputeMode === 'WebGPU Ready' ? 'webgpu' : 'wasm'}`}
              data-testid="photo-client-status-pill"
              title="100% client-side processing — zero server GPU"
            >
              <Cpu size={11} />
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

            <div className="dp-dropdown-anchor">
              <button
                id="photo-nav-export"
                type="button"
                className="dp-top-btn accent"
                onClick={() => setExportPopoverOpen((v) => !v)}
                aria-expanded={exportPopoverOpen}
              >
                <Download size={13} />
                <span>Export</span>
                <ChevronDown size={13} />
              </button>

              {exportPopoverOpen && (
                <div className="dp-export-popover" role="dialog" aria-label="Export Photo">
                  <div className="dp-card-head">
                    <span className="dp-card-title">Export Photo</span>
                    <button
                      type="button"
                      className="dp-icon-xs"
                      onClick={() => setExportPopoverOpen(false)}
                      aria-label="Close Export"
                    >
                      <X size={12} />
                    </button>
                  </div>
                  <div className="dp-card-body">
                    <div className="dp-pill-group full">
                      {(
                        [
                          { id: 'image/png', label: 'PNG' },
                          { id: 'image/jpeg', label: 'JPEG' },
                          { id: 'image/webp', label: 'WebP' },
                        ] as const
                      ).map((fmt) => (
                        <button
                          key={fmt.id}
                          type="button"
                          className={`dp-pill-btn ${exportMime === fmt.id ? 'active' : ''}`}
                          onClick={() => setExportMime(fmt.id)}
                        >
                          {fmt.label}
                        </button>
                      ))}
                    </div>
                    <div className="dp-pill-group full">
                      {([1, 2, 3] as const).map((s) => (
                        <button
                          key={s}
                          type="button"
                          className={`dp-pill-btn ${exportScale === s ? 'active' : ''}`}
                          onClick={() => setExportScale(s)}
                        >
                          {s}×
                        </button>
                      ))}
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
                          min={50}
                          max={100}
                          value={Math.round(exportQuality * 100)}
                          onChange={(e) => onChangeExportQuality(Number(e.target.value) / 100)}
                          className="dp-range"
                          style={
                            {
                              '--dp-pct': `${((Math.round(exportQuality * 100) - 50) / 50) * 100}%`,
                            } as React.CSSProperties
                          }
                        />
                      </div>
                    )}
                    <div className="dp-export-meta mono">
                      {outputWidth} × {outputHeight}px · {formatLabel}
                    </div>
                    <button
                      type="button"
                      className="dp-primary-btn"
                      onClick={() => {
                        onExportImage({
                          mime: exportMime,
                          quality: exportQuality,
                          scale: exportScale,
                        });
                        setExportPopoverOpen(false);
                      }}
                    >
                      <Download size={12} /> Export {formatLabel}
                    </button>
                    <div className="dp-pill-group full">
                      <button
                        type="button"
                        className="dp-pill-btn"
                        onClick={() => {
                          onSaveJson();
                          setExportPopoverOpen(false);
                        }}
                      >
                        <Save size={12} /> Save JSON
                      </button>
                      <button
                        type="button"
                        className="dp-pill-btn"
                        onClick={() => {
                          onLoadJsonClick();
                          setExportPopoverOpen(false);
                        }}
                      >
                        <FolderOpen size={12} /> Open JSON
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </div>
        </header>
      )}

      {/* ============================================================ */}
      {/* MAIN UNIFIED WORKSPACE BODY: LEFT RAIL + DRAWER | CANVAS | RIGHT INSPECTOR */}
      <div className="dp-workspace-body">
        {/* LEFT SHELL: 70px Icon Rail + 288px Collapsible Drawer (Matching /design) */}
        {!isFullScreen && (
          <div className="dp-left-shell">
            <nav
              className="dp-icon-rail"
              data-testid="photo-left-rail"
              aria-label="Photo editing tools"
            >
              <div className="dp-icon-rail-group">
                {/* 1. Library Drawer */}
                <button
                  id="photo-tool-library"
                  type="button"
                  className={`dp-rail-btn ${!leftFlyout && !leftLibraryCollapsed ? 'active' : ''}`}
                  onClick={() => {
                    if (!leftFlyout && !leftLibraryCollapsed) {
                      setLeftLibraryCollapsed(true);
                    } else {
                      if (cropRect) onCancelCrop();
                      if (expandActive) onCancelExpand?.();
                      onSetMaskOverlay?.(false);
                      setLeftFlyout(null);
                      setLeftLibraryCollapsed(false);
                    }
                  }}
                  title="Photo Library & Batch Info"
                  aria-label="Library"
                  data-testid="rail-btn-library"
                >
                  <LayoutGrid
                    size={18}
                    strokeWidth={!leftFlyout && !leftLibraryCollapsed ? 2.2 : 1.85}
                  />
                  <span>Library</span>
                </button>

                {/* 2. Edit / Light & Color */}
                <button
                  id="photo-tool-light-color"
                  type="button"
                  className={`dp-rail-btn ${!leftFlyout && leftLibraryCollapsed && !cropRect && !expandActive && activeTool !== 'pan' ? 'active' : ''}`}
                  onClick={() => {
                    if (cropRect) onCancelCrop();
                    if (expandActive) onCancelExpand?.();
                    onSetMaskOverlay?.(false);
                    setLeftFlyout(null);
                    setLeftLibraryCollapsed(true);
                    onSelectTool('select');
                    setRightCollapsed(false);
                  }}
                  title="Edit / Light & Color (E)"
                  aria-label="Edit Light and Color"
                  data-testid="rail-btn-light-color"
                >
                  <Sliders
                    size={18}
                    strokeWidth={
                      !leftFlyout &&
                      leftLibraryCollapsed &&
                      !cropRect &&
                      !expandActive &&
                      activeTool !== 'pan'
                        ? 2.2
                        : 1.85
                    }
                  />
                  <span>Edit</span>
                </button>

                {/* 3. AI & Enhance */}
                <button
                  id="photo-tool-ai"
                  type="button"
                  className={`dp-rail-btn ${leftFlyout === 'ai' ? 'active' : ''}`}
                  onClick={() => {
                    if (cropRect) onCancelCrop();
                    if (expandActive) onCancelExpand?.();
                    onSetMaskOverlay?.(false);
                    toggleLeftFlyout('ai');
                  }}
                  title="AI & Enhance (Upscale, Denoise, Face Recovery, BG Remove, Sky, Lens Blur, Object Remove)"
                  aria-label="AI and Enhance"
                  data-testid="rail-btn-ai"
                >
                  <Sparkles size={18} strokeWidth={leftFlyout === 'ai' ? 2.2 : 1.85} />
                  <span>AI</span>
                </button>

                {/* 4. Crop & Geometry */}
                <button
                  id="photo-tool-crop"
                  type="button"
                  className={`dp-rail-btn ${cropRect || leftFlyout === 'crop' ? 'active' : ''}`}
                  onClick={() => {
                    if (expandActive) onCancelExpand?.();
                    onSetMaskOverlay?.(false);
                    if (cropRect || leftFlyout === 'crop') {
                      if (cropRect) onCancelCrop();
                      setLeftFlyout(null);
                    } else {
                      onStartCrop();
                      setLeftFlyout('crop');
                    }
                  }}
                  title="Crop & Geometry (C)"
                  aria-label="Crop and Geometry"
                  data-testid="rail-btn-crop"
                >
                  <Crop size={18} strokeWidth={cropRect || leftFlyout === 'crop' ? 2.2 : 1.85} />
                  <span>Crop</span>
                </button>

                {/* 5. Remove / Heal */}
                <button
                  id="photo-tool-heal"
                  type="button"
                  className={`dp-rail-btn ${leftFlyout === 'heal' || activeTool === 'spot-heal' || activeTool === 'clone-stamp' ? 'active' : ''}`}
                  onClick={() => {
                    if (cropRect) onCancelCrop();
                    if (expandActive) onCancelExpand?.();
                    onSetMaskOverlay?.(false);
                    if (leftFlyout === 'heal') {
                      setLeftFlyout(null);
                      if (activeTool === 'spot-heal' || activeTool === 'clone-stamp') {
                        onSelectTool('select');
                      }
                    } else {
                      setLeftFlyout('heal');
                    }
                  }}
                  title="Remove & Heal (Object Remove, Smooth Skin, Clone)"
                  aria-label="Remove and Heal"
                  data-testid="rail-btn-heal"
                >
                  <Wand2
                    size={18}
                    strokeWidth={
                      leftFlyout === 'heal' ||
                      activeTool === 'spot-heal' ||
                      activeTool === 'clone-stamp'
                        ? 2.2
                        : 1.85
                    }
                  />
                  <span>Heal</span>
                </button>

                {/* 6. Masking */}
                <button
                  id="photo-tool-layers"
                  type="button"
                  className={`dp-rail-btn ${leftFlyout === 'layers' ? 'active' : ''}`}
                  onClick={() => {
                    if (cropRect) onCancelCrop();
                    if (expandActive) onCancelExpand?.();
                    toggleLeftFlyout('layers');
                  }}
                  title="Masking (Subject, Sky, Color, Luminance, Brush)"
                  aria-label="Masking"
                  data-testid="rail-btn-layers"
                >
                  <Circle size={18} strokeWidth={leftFlyout === 'layers' ? 2.2 : 1.85} />
                  <span>Masks</span>
                </button>

                {/* 7. Presets & Effects */}
                <button
                  id="photo-tool-presets"
                  type="button"
                  className={`dp-rail-btn ${leftFlyout === 'presets' || leftFlyout === 'effects-detail' ? 'active' : ''}`}
                  onClick={() => {
                    if (cropRect) onCancelCrop();
                    if (expandActive) onCancelExpand?.();
                    onSetMaskOverlay?.(false);
                    toggleLeftFlyout('presets');
                  }}
                  title="Presets & Effects"
                  aria-label="Presets and Effects"
                  data-testid="rail-btn-presets"
                >
                  <Aperture
                    size={18}
                    strokeWidth={
                      leftFlyout === 'presets' || leftFlyout === 'effects-detail' ? 2.2 : 1.85
                    }
                  />
                  <span>Presets</span>
                </button>

                {/* 7. Pan / Zoom */}
                <button
                  id="photo-tool-pan"
                  type="button"
                  className={`dp-rail-btn ${activeTool === 'pan' ? 'active' : ''}`}
                  onClick={() => {
                    onSetMaskOverlay?.(false);
                    if (activeTool === 'pan') {
                      onSelectTool('select');
                      onSetZoomPreset('fit');
                    } else {
                      setLeftFlyout(null);
                      onSelectTool('pan');
                    }
                  }}
                  title="Pan / Fit to Screen (Space)"
                  aria-label="Pan and Zoom"
                  data-testid="rail-btn-pan"
                >
                  <Hand size={18} strokeWidth={activeTool === 'pan' ? 2.2 : 1.85} />
                  <span>Pan</span>
                </button>
              </div>

              {/* Bottom Anchor: Settings */}
              <div className="dp-icon-rail-bottom">
                <div className="dp-settings-anchor">
                  <button
                    id="photo-tool-settings"
                    type="button"
                    className={`dp-rail-btn ${settingsOpen ? 'active' : ''}`}
                    onClick={() => setSettingsOpen((v) => !v)}
                    title="Workspace Settings & Project"
                    aria-label="Settings"
                    data-testid="rail-btn-settings"
                  >
                    <Settings size={18} strokeWidth={settingsOpen ? 2.2 : 1.85} />
                    <span>Settings</span>
                  </button>
                  {settingsOpen && (
                    <div className="dp-settings-popover" role="menu">
                      <button
                        type="button"
                        className="dp-popover-item"
                        onClick={() => {
                          onToggleGrid();
                          setSettingsOpen(false);
                        }}
                      >
                        <Grid3x3 size={13} />
                        <span>Grid Overlay: {showGrid ? 'On' : 'Off'}</span>
                      </button>
                      <button
                        type="button"
                        className="dp-popover-item"
                        onClick={() => {
                          onToggleSnap();
                          setSettingsOpen(false);
                        }}
                      >
                        <Magnet size={13} />
                        <span>Snap Guides: {snapEnabled ? 'On' : 'Off'}</span>
                      </button>
                      <button
                        type="button"
                        className="dp-popover-item"
                        onClick={() => {
                          onToggleBefore();
                          setSettingsOpen(false);
                        }}
                      >
                        <Eye size={13} />
                        <span>Before / After Flash (\)</span>
                      </button>
                      <div className="dp-popover-sep" />
                      <button
                        type="button"
                        className="dp-popover-item"
                        onClick={() => {
                          onOpenNewModal();
                          setSettingsOpen(false);
                        }}
                      >
                        <Plus size={13} />
                        <span>New Blank Canvas</span>
                      </button>
                      <button
                        type="button"
                        className="dp-popover-item"
                        onClick={() => {
                          onSaveJson();
                          setSettingsOpen(false);
                        }}
                      >
                        <Save size={13} />
                        <span>Save Project (.json)</span>
                      </button>
                      <button
                        type="button"
                        className="dp-popover-item"
                        onClick={() => {
                          onLoadJsonClick();
                          setSettingsOpen(false);
                        }}
                      >
                        <FolderOpen size={13} />
                        <span>Open Project (.json)</span>
                      </button>
                      {onClearLocalCatalog && (
                        <>
                          <div className="dp-popover-sep" />
                          <button
                            type="button"
                            className="dp-popover-item"
                            data-testid="clear-local-catalog-btn"
                            onClick={() => {
                              onClearLocalCatalog();
                              setSettingsOpen(false);
                            }}
                          >
                            <Trash2 size={13} />
                            <span>Clear Local Catalog</span>
                          </button>
                        </>
                      )}
                    </div>
                  )}
                </div>
              </div>
            </nav>

            {/* DOCKED LEFT DRAWER: Library & Batch Info (when no tool flyout is open) */}
            {!leftFlyout && !leftLibraryCollapsed && (
              <aside
                className="dp-left-library dp-left-drawer"
                data-testid="photo-left-library"
                aria-label="Photo Library and Batch Info"
              >
            {/* 1. Import / Upload Summary Header */}
            <div className="dp-lib-header">
              <div className="dp-lib-header-row">
                <span className="dp-lib-title">LIBRARY</span>
                <div className="dp-lib-header-actions">
                  <button
                    type="button"
                    className={`dp-lib-auto-pill ${autoAdvance ? 'active' : ''}`}
                    onClick={() => onToggleAutoAdvance?.()}
                    title="Auto-Advance to next photo after Pick/Reject/Star (or hold Shift)"
                    data-testid="left-library-autoadvance-btn"
                  >
                    Auto-Adv
                  </button>
                  <button
                    type="button"
                    className="dp-lib-collapse-btn"
                    onClick={() => setLeftLibraryCollapsed(true)}
                    title="Collapse Library Panel"
                    aria-label="Collapse Library Panel"
                    data-testid="left-library-collapse-btn"
                  >
                    <ChevronLeft size={14} />
                  </button>
                </div>
              </div>

              <button
                type="button"
                className="dp-lib-import-btn"
                onClick={onImportFilmstripClick}
                data-testid="left-library-import-btn"
              >
                <Plus size={13} />
                <span>Import Photos</span>
              </button>

              <div className="dp-lib-stats-row" data-testid="left-library-stats">
                <span className="dp-lib-stat-main mono">
                  {libraryStats.all} {libraryStats.all === 1 ? 'Photo' : 'Photos'}
                </span>
                <span className="dp-lib-stat-sub mono">
                  {libraryStats.totalBytes > 0
                    ? formatByteSize(libraryStats.totalBytes)
                    : 'Starter Catalog'}
                </span>
              </div>

              {importProgress && importProgress.total > 0 && (
                <div className="dp-lib-progress" data-testid="left-library-progress">
                  <div className="dp-lib-progress-head">
                    <span>Thumbnails</span>
                    <span className="mono">
                      {importProgress.done}/{importProgress.total}
                    </span>
                  </div>
                  <div className="dp-lib-progress-track">
                    <div
                      className="dp-lib-progress-fill"
                      style={{
                        width: `${Math.round(
                          (importProgress.done / Math.max(1, importProgress.total)) * 100,
                        )}%`,
                      }}
                    />
                  </div>
                </div>
              )}
            </div>

            {/* 2. Quick Library Filters */}
            <div className="dp-lib-filters" role="listbox" aria-label="Quick Library Filters">
              <div className="dp-lib-section-label">CATALOG</div>
              {(
                [
                  { id: 'all', label: 'All Photos', count: libraryStats.all },
                  { id: 'uploaded', label: 'Uploaded / Added', count: libraryStats.uploaded },
                  { id: 'edited', label: 'Edited', count: libraryStats.edited },
                  { id: 'picks', label: 'Picks', count: libraryStats.picks },
                  { id: 'rejected', label: 'Rejected', count: libraryStats.rejected },
                  { id: 'rated', label: '★ Rated', count: libraryStats.rated },
                  { id: 'unrated', label: 'Unrated', count: libraryStats.unrated },
                ] as const
              ).map((flt) => {
                const isActive = libraryFilter === flt.id;
                return (
                  <button
                    key={flt.id}
                    type="button"
                    role="option"
                    aria-selected={isActive}
                    className={`dp-lib-filter-row ${isActive ? 'active' : ''}`}
                    data-testid={`library-filter-${flt.id}`}
                    onClick={() => {
                      setLibraryFilter(flt.id);
                      setFilmstripOpen(true);
                    }}
                  >
                    <span className="dp-lib-filter-label">{flt.label}</span>
                    <span className="dp-lib-filter-count mono">{flt.count}</span>
                  </button>
                );
              })}

              {/* Batch Copy / Paste / Sync Settings */}
              <div className="dp-lib-sync-block">
                <div className="dp-lib-section-label">SETTINGS SYNC</div>
                <div className="dp-lib-sync-row">
                  <div className="dp-copy-popover-anchor">
                    <button
                      type="button"
                      className={`dp-lib-sync-btn ${copyPopoverOpen ? 'active' : ''}`}
                      onClick={() => setCopyPopoverOpen((v) => !v)}
                      title="Copy Settings (Ctrl/Cmd+Shift+C)"
                      data-testid="copy-settings-btn"
                    >
                      <Copy size={11} />
                      <span>Copy</span>
                    </button>
                    {copyPopoverOpen && (
                      <div
                        className="dp-copy-checklist-popover"
                        data-testid="copy-settings-popover"
                        role="dialog"
                        aria-label="Copy Settings Checklist"
                      >
                        <div className="dp-copy-checklist-title">Copy Settings</div>
                        {(
                          [
                            ['lightTone', 'Light & Tone'],
                            ['colorPoint', 'Color & Point Color'],
                            ['toneCurve', 'Tone Curve'],
                            ['colorWheels', 'Color Wheels'],
                            ['detailEffects', 'Detail & Effects'],
                            ['preset', 'Preset'],
                            ['crop', 'Crop'],
                          ] as const
                        ).map(([key, label]) => (
                          <label key={key} className="dp-copy-check-item">
                            <input
                              type="checkbox"
                              checked={copyMask[key]}
                              onChange={(e) =>
                                setCopyMask((prev) => ({
                                  ...prev,
                                  [key]: e.target.checked,
                                }))
                              }
                            />
                            <span>{label}</span>
                          </label>
                        ))}
                        <div className="dp-copy-checklist-actions">
                          <button
                            type="button"
                            className="dp-copy-cancel-btn"
                            onClick={() => setCopyPopoverOpen(false)}
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            className="dp-copy-confirm-btn"
                            data-testid="copy-settings-confirm-btn"
                            onClick={() => {
                              onCopySettings?.(copyMask);
                              setCopyPopoverOpen(false);
                            }}
                          >
                            Copy
                          </button>
                        </div>
                      </div>
                    )}
                  </div>

                  <button
                    type="button"
                    className="dp-lib-sync-btn"
                    disabled={!hasCopiedEdits}
                    onClick={() => onPasteSettings?.()}
                    title="Paste Settings to Active Photo (Ctrl/Cmd+Shift+V)"
                    data-testid="paste-settings-btn"
                  >
                    <ClipboardPaste size={11} />
                    <span>Paste</span>
                  </button>
                </div>

                <button
                  type="button"
                  className="dp-lib-sync-all-btn"
                  disabled={!hasCopiedEdits || selectedPhotoIds.size === 0}
                  onClick={() => {
                    const targets = Array.from(selectedPhotoIds);
                    if (targets.length > 0) {
                      onSyncSettingsToPhotos?.(targets);
                    }
                  }}
                  title="Apply copied settings to all Shift/Ctrl-selected filmstrip photos"
                  data-testid="sync-selected-btn"
                >
                  <RefreshCw size={11} />
                  <span>
                    Sync Selected{selectedPhotoIds.size > 0 ? ` (${selectedPhotoIds.size})` : ''}
                  </span>
                </button>
              </div>
            </div>

            {/* 3. Active Photo Info + Quick Culling Controls pinned to bottom */}
            <div className="dp-lib-active-info" data-testid="left-library-active-info">
              <div className="dp-lib-section-label">ACTIVE PHOTO</div>
              <div className="dp-lib-filename" title={activePhotoInfo.filename}>
                {activePhotoInfo.filename}
              </div>
              <div className="dp-lib-meta-grid">
                <div className="dp-lib-meta-item">
                  <span className="dp-lib-meta-key">Size</span>
                  <span className="dp-lib-meta-val mono">
                    {docWidth} × {docHeight} · {formatMegapixels(docWidth, docHeight)}
                  </span>
                </div>
                <div className="dp-lib-meta-item">
                  <span className="dp-lib-meta-key">File</span>
                  <span className="dp-lib-meta-val mono">
                    {activePhotoInfo.fileSize ? `${activePhotoInfo.fileSize} · ` : ''}
                    {activePhotoInfo.formatLabel} · sRGB
                  </span>
                </div>
                <div className="dp-lib-meta-item">
                  <span className="dp-lib-meta-key">Edits</span>
                  <span className="dp-lib-meta-val">{activePhotoEditSummary.label}</span>
                </div>
              </div>

              {/* Compact Pick / Reject / 1-5 Star Culling Bar */}
              {(() => {
                const activeMeta = photoMetaMap[activePhotoId];
                const activeFlag = activeMeta?.flag ?? 'none';
                const activeRating = activeMeta?.rating ?? 0;
                return (
                  <div className="dp-lib-cull-bar" data-testid="active-photo-cull-bar">
                    <div className="dp-lib-flag-group">
                      <button
                        type="button"
                        className={`dp-cull-flag-btn pick ${activeFlag === 'pick' ? 'active' : ''}`}
                        onClick={() =>
                          onSetPhotoFlag?.(
                            activePhotoId,
                            activeFlag === 'pick' ? 'none' : 'pick',
                          )
                        }
                        title="Mark Pick (P)"
                        aria-label="Mark Pick"
                        data-testid="cull-pick-btn"
                      >
                        <Check size={11} />
                        <span>Pick</span>
                      </button>
                      <button
                        type="button"
                        className={`dp-cull-flag-btn reject ${activeFlag === 'reject' ? 'active' : ''}`}
                        onClick={() =>
                          onSetPhotoFlag?.(
                            activePhotoId,
                            activeFlag === 'reject' ? 'none' : 'reject',
                          )
                        }
                        title="Mark Reject (X)"
                        aria-label="Mark Reject"
                        data-testid="cull-reject-btn"
                      >
                        <X size={11} />
                        <span>Reject</span>
                      </button>
                    </div>

                    <div className="dp-lib-stars" role="group" aria-label="Star Rating">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          className={`dp-cull-star-btn ${activeRating >= star ? 'filled' : ''}`}
                          onClick={() =>
                            onSetPhotoRating(activePhotoId, activeRating === star ? 0 : star)
                          }
                          title={`Rate ${star} Star${star === 1 ? '' : 's'} (${star})`}
                          aria-label={`Rate ${star} stars`}
                          data-testid={`cull-star-${star}`}
                        >
                          <Star
                            size={11}
                            fill={activeRating >= star ? 'currentColor' : 'none'}
                          />
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })()}
            </div>
          </aside>
        )}

            {/* DOCKED LEFT TOOL DRAWER (Matching /design's 288px Collapsible Drawer) */}
            {leftFlyout && (
              <aside
                className="dp-left-flyout dp-left-drawer"
                data-testid="photo-tool-flyout"
                aria-label="Tool Options"
              >
                <div className="dp-flyout-head dp-drawer-header">
                  <span className="dp-drawer-title">
                    {leftFlyout === 'ai'
                      ? 'AI & Enhance'
                      : leftFlyout === 'light-color'
                        ? 'Light & Color'
                        : leftFlyout === 'effects-detail'
                          ? 'Effects & Detail'
                          : leftFlyout === 'presets'
                            ? 'Presets & Effects'
                            : leftFlyout === 'layers'
                              ? 'Masking'
                              : leftFlyout === 'crop'
                                ? 'Crop & Geometry'
                                : leftFlyout === 'heal'
                                  ? 'Remove & Heal'
                                  : leftFlyout === 'skin-smooth'
                                    ? 'Smooth Skin'
                                    : 'Clone Stamp'}
                  </span>
                  <button
                    type="button"
                    className="dp-drawer-collapse-btn"
                    onClick={() => setLeftFlyout(null)}
                    title="Collapse Drawer"
                    aria-label="Close Tool Options"
                  >
                    <ChevronLeft size={15} />
                  </button>
                </div>

                <div className="dp-inspector-scroll">
              {/* Flyout: AI & Enhance (Dedicated Left Drawer) */}
              {leftFlyout === 'ai' && (
                <div className="dp-ai-drawer-stack" data-testid="photo-left-ai-drawer">
                  <div className="dp-ai-group" data-testid="ai-group-enhance">
                    <div className="dp-ai-group-label">Enhance &amp; Restore</div>
                    <div className="dp-topaz-rows">
                {/* Row 2: Upscale */}
                {onRunUpscale && (() => {
                  const isOpen = upscaleRowOpen || upscaleBusy || Boolean(upscaleStatus);
                  return (
                    <div
                      className={`dp-topaz-row ${isOpen ? 'expanded' : ''}`}
                      data-testid="topaz-row-upscale"
                    >
                      <div className="dp-topaz-row-head">
                        <button
                          type="button"
                          className="dp-topaz-row-label"
                          onClick={() => setUpscaleRowOpen((v) => !v)}
                        >
                          <ArrowUpRight size={13} className="dp-topaz-icon dp-icon-ai" />
                          <span>Upscale</span>
                        </button>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={isOpen}
                          disabled={!targetImageLayer}
                          className={`dp-topaz-switch ${isOpen ? 'on' : ''}`}
                          onClick={() => setUpscaleRowOpen((v) => !v)}
                          aria-label="Toggle Upscale"
                        />
                      </div>
                      {isOpen && (
                        <div className="dp-topaz-row-body" data-testid="desktop-upscale-card">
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
                          <p className="dp-topaz-desc">
                            Client-side SPAN super-resolution with tiled WebGPU/WASM execution.
                          </p>
                          <div
                            className="dp-ai-status-slot"
                            role="status"
                            aria-live="polite"
                            data-testid="upscale-status"
                          >
                            {upscaleStatus ?? ''}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Row 4d: AI Denoise (tiled ONNX + YCbCr bilateral fallback) */}
                {onToggleAiDenoise && (() => {
                  const isOpen = aiDenoise.enabled || Boolean(aiDenoiseStatus);
                  return (
                    <div
                      className={`dp-topaz-row ${isOpen ? 'expanded' : ''}`}
                      data-testid="topaz-row-denoise"
                    >
                      <div className="dp-topaz-row-head">
                        <button
                          type="button"
                          className="dp-topaz-row-label"
                          disabled={!targetImageLayer}
                          onClick={() => onToggleAiDenoise(!aiDenoise.enabled)}
                        >
                          <Sparkles size={13} className="dp-topaz-icon dp-icon-ai" />
                          <span>AI Denoise</span>
                        </button>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={aiDenoise.enabled}
                          disabled={!targetImageLayer}
                          className={`dp-topaz-switch ${aiDenoise.enabled ? 'on' : ''}`}
                          onClick={() => onToggleAiDenoise(!aiDenoise.enabled)}
                          aria-label="Toggle AI Denoise"
                          data-testid="topaz-denoise-toggle"
                        />
                      </div>
                      {isOpen && (
                        <div className="dp-topaz-row-body" data-testid="desktop-denoise-card">
                          <div className="dp-slider-row">
                            <div className="dp-slider-head">
                              <span className="dp-slider-label">Strength</span>
                              <span className="dp-slider-val mono">
                                {Math.round(aiDenoise.strength)}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              value={aiDenoise.strength}
                              onDoubleClick={() =>
                                onUpdateAiDenoise?.({ strength: DEFAULT_AI_DENOISE.strength })
                              }
                              onChange={(e) =>
                                onUpdateAiDenoise?.({ strength: Number(e.target.value) })
                              }
                              className="dp-range"
                              data-testid="denoise-strength-slider"
                              style={{ '--dp-pct': `${aiDenoise.strength}%` } as React.CSSProperties}
                            />
                          </div>
                          <div className="dp-slider-row">
                            <div className="dp-slider-head">
                              <span className="dp-slider-label">Preserve Detail</span>
                              <span className="dp-slider-val mono">
                                {Math.round(aiDenoise.preserveDetail)}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              value={aiDenoise.preserveDetail}
                              onDoubleClick={() =>
                                onUpdateAiDenoise?.({
                                  preserveDetail: DEFAULT_AI_DENOISE.preserveDetail,
                                })
                              }
                              onChange={(e) =>
                                onUpdateAiDenoise?.({ preserveDetail: Number(e.target.value) })
                              }
                              className="dp-range"
                              data-testid="denoise-detail-slider"
                              style={
                                { '--dp-pct': `${aiDenoise.preserveDetail}%` } as React.CSSProperties
                              }
                            />
                          </div>
                          <div className="dp-slider-row">
                            <div className="dp-slider-head">
                              <span className="dp-slider-label">Color Noise (Chroma)</span>
                              <span className="dp-slider-val mono">
                                {Math.round(aiDenoise.colorNoise)}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              value={aiDenoise.colorNoise}
                              onDoubleClick={() =>
                                onUpdateAiDenoise?.({
                                  colorNoise: DEFAULT_AI_DENOISE.colorNoise,
                                })
                              }
                              onChange={(e) =>
                                onUpdateAiDenoise?.({ colorNoise: Number(e.target.value) })
                              }
                              className="dp-range"
                              data-testid="denoise-chroma-slider"
                              style={
                                { '--dp-pct': `${aiDenoise.colorNoise}%` } as React.CSSProperties
                              }
                            />
                          </div>
                          <div className="dp-pill-group full">
                            {aiDenoiseBusy && onCancelAiDenoise ? (
                              <button
                                type="button"
                                className="dp-pill-btn"
                                onClick={onCancelAiDenoise}
                                data-testid="denoise-cancel-btn"
                              >
                                <X size={12} /> Cancel
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="dp-pill-btn"
                                disabled={aiDenoiseBusy}
                                onClick={onResetAiDenoise}
                              >
                                <RotateCcw size={12} /> Reset
                              </button>
                            )}
                            <button
                              type="button"
                              className="dp-pill-btn active"
                              disabled={aiDenoiseBusy}
                              onClick={onApplyAiDenoise}
                              data-testid="denoise-apply-btn"
                            >
                              <Check size={12} /> Apply
                            </button>
                          </div>
                          <div
                            className="dp-ai-status-slot"
                            role="status"
                            aria-live="polite"
                            data-testid="denoise-status"
                          >
                            {aiDenoiseStatus ?? ''}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Row 4c: AI Face Recovery (reuses MediaPipe FaceLandmarker) */}
                {onToggleFaceRestore && (() => {
                  const isOpen = faceRestore.enabled || Boolean(faceRestoreStatus);
                  return (
                    <div
                      className={`dp-topaz-row ${isOpen ? 'expanded' : ''}`}
                      data-testid="topaz-row-face-restore"
                    >
                      <div className="dp-topaz-row-head">
                        <button
                          type="button"
                          className="dp-topaz-row-label"
                          disabled={!targetImageLayer || faceRestoreBusy}
                          onClick={() => onToggleFaceRestore(!faceRestore.enabled)}
                        >
                          <Smile size={13} className="dp-topaz-icon dp-icon-ai" />
                          <span>Face Recovery</span>
                          {faceRestore.enabled && (
                            <span
                              className="dp-face-count-badge mono"
                              data-testid="face-restore-count"
                            >
                              {faceRestore.detectedFaces}{' '}
                              {faceRestore.detectedFaces === 1 ? 'face' : 'faces'}
                            </span>
                          )}
                        </button>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={faceRestore.enabled}
                          disabled={!targetImageLayer || faceRestoreBusy}
                          className={`dp-topaz-switch ${faceRestore.enabled ? 'on' : ''}`}
                          onClick={() => onToggleFaceRestore(!faceRestore.enabled)}
                          aria-label="Toggle Face Recovery"
                          data-testid="topaz-face-restore-toggle"
                        />
                      </div>
                      {isOpen && (
                        <div className="dp-topaz-row-body" data-testid="desktop-face-restore-card">
                          <div className="dp-slider-row">
                            <div className="dp-slider-head">
                              <span className="dp-slider-label">Strength</span>
                              <span className="dp-slider-val mono">
                                {Math.round(faceRestore.strength)}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              value={faceRestore.strength}
                              disabled={faceRestoreBusy}
                              onDoubleClick={() =>
                                onUpdateFaceRestore?.({ strength: DEFAULT_FACE_RESTORE.strength })
                              }
                              onChange={(e) =>
                                onUpdateFaceRestore?.({ strength: Number(e.target.value) })
                              }
                              className="dp-range"
                              data-testid="face-restore-strength-slider"
                              style={{ '--dp-pct': `${faceRestore.strength}%` } as React.CSSProperties}
                            />
                          </div>
                          <div className="dp-slider-row">
                            <div className="dp-slider-head">
                              <span className="dp-slider-label">Eye &amp; Detail Crispness</span>
                              <span className="dp-slider-val mono">
                                {Math.round(faceRestore.eyeCrispness)}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              value={faceRestore.eyeCrispness}
                              disabled={faceRestoreBusy}
                              onDoubleClick={() =>
                                onUpdateFaceRestore?.({
                                  eyeCrispness: DEFAULT_FACE_RESTORE.eyeCrispness,
                                })
                              }
                              onChange={(e) =>
                                onUpdateFaceRestore?.({ eyeCrispness: Number(e.target.value) })
                              }
                              className="dp-range"
                              data-testid="face-restore-eye-slider"
                              style={
                                { '--dp-pct': `${faceRestore.eyeCrispness}%` } as React.CSSProperties
                              }
                            />
                          </div>
                          <div className="dp-pill-group full">
                            <button
                              type="button"
                              className="dp-pill-btn"
                              disabled={faceRestoreBusy}
                              onClick={onResetFaceRestore}
                            >
                              <RotateCcw size={12} /> Reset
                            </button>
                            <button
                              type="button"
                              className="dp-pill-btn active"
                              disabled={faceRestoreBusy || faceRestore.detectedFaces === 0}
                              onClick={onApplyFaceRestore}
                              data-testid="face-restore-apply-btn"
                            >
                              <Check size={12} /> Apply
                            </button>
                          </div>
                          <div
                            className="dp-ai-status-slot"
                            role="status"
                            aria-live="polite"
                            data-testid="face-restore-status"
                          >
                            {faceRestoreStatus ?? ''}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Row 4e: B&W -> Color (DDColor-tiny fp16 with CIELAB full-res L compositing) */}
                {onToggleColorize && (() => {
                  const isOpen = colorizeRowOpen || colorize.enabled || Boolean(colorizeStatus);
                  return (
                    <div
                      className={`dp-topaz-row ${isOpen ? 'expanded' : ''}`}
                      data-testid="topaz-row-colorize"
                    >
                      <div className="dp-topaz-row-head">
                        <button
                          type="button"
                          className="dp-topaz-row-label"
                          disabled={!targetImageLayer}
                          onClick={() => setColorizeRowOpen((v) => !v)}
                        >
                          <Palette size={13} className="dp-topaz-icon dp-icon-ai" />
                          <span>Colorize (B&amp;W → Color)</span>
                        </button>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={isOpen}
                          disabled={!targetImageLayer}
                          className={`dp-topaz-switch ${isOpen ? 'on' : ''}`}
                          onClick={() => {
                            if (colorize.enabled) {
                              setColorizeRowOpen(false);
                              onToggleColorize(false);
                            } else {
                              setColorizeRowOpen((v) => !v);
                            }
                          }}
                          aria-label="Toggle Colorize"
                          data-testid="topaz-colorize-toggle"
                        />
                      </div>
                      {isOpen && (
                        <div className="dp-topaz-row-body" data-testid="desktop-colorize-card">
                          <div className="dp-slider-row">
                            <div className="dp-slider-head">
                              <span className="dp-slider-label">Color Strength</span>
                              <span className="dp-slider-val mono">
                                {Math.round(colorize.intensity)}%
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              value={colorize.intensity}
                              disabled={colorizeBusy}
                              onDoubleClick={() =>
                                onUpdateColorize?.({ intensity: DEFAULT_COLORIZE.intensity })
                              }
                              onChange={(e) =>
                                onUpdateColorize?.({ intensity: Number(e.target.value) })
                              }
                              className="dp-range"
                              data-testid="colorize-strength-slider"
                              style={{ '--dp-pct': `${colorize.intensity}%` } as React.CSSProperties}
                            />
                          </div>
                          <div className="dp-pill-group full">
                            {colorizeBusy && onCancelColorize ? (
                              <button
                                type="button"
                                className="dp-pill-btn"
                                onClick={onCancelColorize}
                                data-testid="colorize-cancel-btn"
                              >
                                <X size={12} /> Cancel
                              </button>
                            ) : !colorize.enabled ? (
                              <button
                                type="button"
                                className="dp-pill-btn active"
                                disabled={!targetImageLayer}
                                onClick={() => onToggleColorize(true)}
                                data-testid="colorize-run-btn"
                              >
                                <Palette size={12} /> Colorize
                              </button>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  className="dp-pill-btn"
                                  disabled={colorizeBusy}
                                  onClick={onResetColorize}
                                >
                                  <RotateCcw size={12} /> Reset
                                </button>
                                <button
                                  type="button"
                                  className="dp-pill-btn active"
                                  disabled={colorizeBusy}
                                  onClick={onApplyColorize}
                                  data-testid="colorize-apply-btn"
                                >
                                  <Check size={12} /> Apply
                                </button>
                              </>
                            )}
                          </div>
                          <div
                            className="dp-ai-status-slot dp-ai-status-wrap"
                            role="status"
                            aria-live="polite"
                            data-testid="colorize-status"
                            style={{
                              display: 'block',
                              width: '100%',
                              minWidth: 0,
                              maxWidth: '100%',
                              whiteSpace: 'normal',
                              overflowWrap: 'anywhere',
                              wordBreak: 'break-word',
                              overflow: 'visible',
                              textOverflow: 'clip',
                            }}
                          >
                            {colorizeStatus ?? ''}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Row 4f: Auto Scratch Repair (Scratch Detector + Tiled MI-GAN) */}
                {onToggleScratchRepair && (() => {
                  const isOpen = scratchRowOpen || scratchRepair.enabled || Boolean(scratchRepairStatus);
                  return (
                    <div
                      className={`dp-topaz-row ${isOpen ? 'expanded' : ''}`}
                      data-testid="topaz-row-scratch-repair"
                    >
                      <div className="dp-topaz-row-head">
                        <button
                          type="button"
                          className="dp-topaz-row-label"
                          disabled={!targetImageLayer}
                          onClick={() => setScratchRowOpen((v) => !v)}
                        >
                          <Wand2 size={13} className="dp-topaz-icon dp-icon-ai" />
                          <span>Auto Scratch Repair</span>
                          {scratchRepair.enabled && scratchRepair.coveragePct > 0 && (
                            <span
                              className="dp-face-count-badge mono"
                              data-testid="scratch-repair-coverage"
                            >
                              {scratchRepair.coveragePct}%
                            </span>
                          )}
                        </button>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={isOpen}
                          disabled={!targetImageLayer}
                          className={`dp-topaz-switch ${isOpen ? 'on' : ''}`}
                          onClick={() => {
                            if (scratchRepair.enabled) {
                              setScratchRowOpen(false);
                              onToggleScratchRepair(false);
                            } else {
                              setScratchRowOpen((v) => !v);
                            }
                          }}
                          aria-label="Toggle Auto Scratch Repair"
                          data-testid="topaz-scratch-repair-toggle"
                        />
                      </div>
                      {isOpen && (
                        <div className="dp-topaz-row-body" data-testid="desktop-scratch-repair-card">
                          <div className="dp-slider-row">
                            <div className="dp-slider-head">
                              <span className="dp-slider-label">Mask Sensitivity</span>
                              <span className="dp-slider-val mono">
                                {Math.round(scratchRepair.sensitivity)}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              value={scratchRepair.sensitivity}
                              disabled={scratchRepairBusy}
                              onDoubleClick={() =>
                                onUpdateScratchRepair?.({
                                  sensitivity: DEFAULT_SCRATCH_REPAIR.sensitivity,
                                })
                              }
                              onChange={(e) =>
                                onUpdateScratchRepair?.({ sensitivity: Number(e.target.value) })
                              }
                              className="dp-range"
                              data-testid="scratch-sensitivity-slider"
                              style={
                                { '--dp-pct': `${scratchRepair.sensitivity}%` } as React.CSSProperties
                              }
                            />
                          </div>
                          <label className="dp-restore-check" data-testid="scratch-show-mask-label">
                            <input
                              type="checkbox"
                              checked={scratchRepair.showMask}
                              disabled={scratchRepairBusy || scratchRepair.coveragePct === 0}
                              onChange={(e) =>
                                onUpdateScratchRepair?.({ showMask: e.target.checked })
                              }
                              data-testid="scratch-show-mask-btn"
                            />
                            <span>Show Mask Preview</span>
                          </label>
                          <div className="dp-pill-group full">
                            {scratchRepairBusy && onCancelScratchRepair ? (
                              <button
                                type="button"
                                className="dp-pill-btn"
                                onClick={onCancelScratchRepair}
                                data-testid="scratch-cancel-btn"
                              >
                                <X size={12} /> Cancel
                              </button>
                            ) : !scratchRepair.enabled ? (
                              <button
                                type="button"
                                className="dp-pill-btn active"
                                disabled={!targetImageLayer}
                                onClick={() => onToggleScratchRepair(true)}
                                data-testid="scratch-run-btn"
                              >
                                <Wand2 size={12} /> Repair Scratches
                              </button>
                            ) : (
                              <>
                                <button
                                  type="button"
                                  className="dp-pill-btn"
                                  disabled={scratchRepairBusy}
                                  onClick={onResetScratchRepair}
                                >
                                  <RotateCcw size={12} /> Reset
                                </button>
                                <button
                                  type="button"
                                  className="dp-pill-btn active"
                                  disabled={scratchRepairBusy || scratchRepair.coveragePct === 0}
                                  onClick={onApplyScratchRepair}
                                  data-testid="scratch-apply-btn"
                                >
                                  <Check size={12} /> Apply
                                </button>
                              </>
                            )}
                          </div>
                          <div
                            className="dp-ai-status-slot dp-ai-status-wrap"
                            role="status"
                            aria-live="polite"
                            data-testid="scratch-repair-status"
                            style={{
                              display: 'block',
                              width: '100%',
                              minWidth: 0,
                              maxWidth: '100%',
                              whiteSpace: 'normal',
                              overflowWrap: 'anywhere',
                              wordBreak: 'break-word',
                              overflow: 'visible',
                              textOverflow: 'clip',
                            }}
                          >
                            {scratchRepairStatus ?? ''}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Row 4g: Auto-Restore (One-Click Sequential: Scratches -> GFPGAN -> SPAN 2x -> DDColor) */}
                {onRunAutoRestore && (() => {
                  const isOpen = autoRestoreRowOpen || autoRestoreBusy || Boolean(autoRestoreStatus);
                  const hasStageSelected =
                    autoRestore.enableScratchRepair ||
                    autoRestore.enableFaceRestore ||
                    autoRestore.enableUpscale2x ||
                    autoRestore.enableColorize;
                  return (
                    <div
                      className={`dp-topaz-row ${isOpen ? 'expanded' : ''}`}
                      data-testid="topaz-row-auto-restore"
                    >
                      <div className="dp-topaz-row-head">
                        <button
                          type="button"
                          className="dp-topaz-row-label"
                          disabled={!targetImageLayer}
                          onClick={() => setAutoRestoreRowOpen((v) => !v)}
                        >
                          <Sparkles size={13} className="dp-topaz-icon dp-icon-ai" />
                          <span>Auto-Restore</span>
                        </button>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={isOpen}
                          disabled={!targetImageLayer}
                          className={`dp-topaz-switch ${isOpen ? 'on' : ''}`}
                          onClick={() => setAutoRestoreRowOpen((v) => !v)}
                          aria-label="Toggle Auto-Restore"
                          data-testid="topaz-auto-restore-toggle"
                        />
                      </div>
                      {isOpen && (
                        <div className="dp-topaz-row-body" data-testid="desktop-auto-restore-card">
                          <div className="dp-restore-checklist">
                            <label className="dp-restore-check">
                              <input
                                type="checkbox"
                                checked={autoRestore.enableScratchRepair}
                                disabled={autoRestoreBusy}
                                onChange={(e) =>
                                  onUpdateAutoRestore?.({
                                    enableScratchRepair: e.target.checked,
                                  })
                                }
                                data-testid="auto-restore-stage-scratch"
                              />
                              <span>Fix Scratches</span>
                            </label>
                            <label className="dp-restore-check">
                              <input
                                type="checkbox"
                                checked={autoRestore.enableFaceRestore}
                                disabled={autoRestoreBusy}
                                onChange={(e) =>
                                  onUpdateAutoRestore?.({
                                    enableFaceRestore: e.target.checked,
                                  })
                                }
                                data-testid="auto-restore-stage-face"
                              />
                              <span>Restore Faces (GFPGAN)</span>
                            </label>
                            <label className="dp-restore-check">
                              <input
                                type="checkbox"
                                checked={autoRestore.enableUpscale2x}
                                disabled={autoRestoreBusy}
                                onChange={(e) =>
                                  onUpdateAutoRestore?.({
                                    enableUpscale2x: e.target.checked,
                                  })
                                }
                                data-testid="auto-restore-stage-upscale"
                              />
                              <span>Upscale 2× (SPAN)</span>
                            </label>
                            <label className="dp-restore-check">
                              <input
                                type="checkbox"
                                checked={autoRestore.enableColorize}
                                disabled={autoRestoreBusy}
                                onChange={(e) =>
                                  onUpdateAutoRestore?.({
                                    enableColorize: e.target.checked,
                                  })
                                }
                                data-testid="auto-restore-stage-colorize"
                              />
                              <span>Colorize (DDColor)</span>
                            </label>
                          </div>
                          <div className="dp-pill-group full">
                            {autoRestoreBusy && onCancelAutoRestore ? (
                              <button
                                type="button"
                                className="dp-pill-btn"
                                onClick={onCancelAutoRestore}
                                data-testid="auto-restore-cancel-btn"
                              >
                                <X size={12} /> Cancel
                              </button>
                            ) : (
                              <button
                                type="button"
                                className="dp-pill-btn active"
                                disabled={!targetImageLayer || !hasStageSelected || autoRestoreBusy}
                                onClick={onRunAutoRestore}
                                data-testid="auto-restore-run-btn"
                              >
                                <Sparkles size={12} /> Auto-Restore
                              </button>
                            )}
                          </div>
                          <div
                            className="dp-ai-status-slot dp-ai-status-wrap"
                            role="status"
                            aria-live="polite"
                            data-testid="auto-restore-status"
                            style={{
                              display: 'block',
                              width: '100%',
                              minWidth: 0,
                              maxWidth: '100%',
                              whiteSpace: 'normal',
                              overflowWrap: 'anywhere',
                              wordBreak: 'break-word',
                              overflow: 'visible',
                              textOverflow: 'clip',
                            }}
                          >
                            {autoRestoreStatus ?? ''}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}

                    {/* Row 1: Autopilot */}
                    {onRunAutopilot && (
                      <div
                        className={`dp-topaz-row ${autopilotReport ? 'expanded' : ''}`}
                    data-testid="topaz-row-autopilot"
                  >
                    <div className="dp-topaz-row-head">
                      <button
                        type="button"
                        className="dp-topaz-row-label"
                        onClick={() =>
                          autopilotReport ? onDismissAutopilot?.() : onRunAutopilot()
                        }
                        data-testid="desktop-autopilot-btn"
                      >
                        <Sparkles size={13} className="dp-topaz-icon dp-icon-ai" />
                        <span>Autopilot</span>
                      </button>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={Boolean(autopilotReport)}
                        disabled={autopilotBusy || !targetImageLayer}
                        className={`dp-topaz-switch ${autopilotReport ? 'on' : ''}`}
                        onClick={() =>
                          autopilotReport ? onDismissAutopilot?.() : onRunAutopilot()
                        }
                        aria-label="Toggle Autopilot"
                      />
                    </div>
                    {autopilotReport && (
                      <div
                        className="dp-topaz-row-body"
                        data-testid="desktop-autopilot-suggestions"
                      >
                        {autopilotReport.recommendations.length === 0 ? (
                          <p className="dp-topaz-desc">
                            Photo looks well-balanced — no auto fixes needed.
                          </p>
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
                                  onClick={() => {
                                    setUpscaleRowOpen(true);
                                    onRunUpscale(2);
                                  }}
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

                    </div>
                  </div>
                  <div className="dp-ai-group" data-testid="ai-group-scene">
                    <div className="dp-ai-group-label">Scene &amp; Background</div>
                    <div className="dp-topaz-rows">
                {/* Row 6: Background Remove */}
                {(() => {
                  const isOpen = bgRemoveRowOpen || Boolean(bgRemovalStatus);
                  return (
                    <div
                      className={`dp-topaz-row dp-topaz-tone-retouch ${isOpen ? 'expanded' : ''}`}
                      data-testid="topaz-row-bg-remove"
                    >
                      <div className="dp-topaz-row-head">
                        <button
                          type="button"
                          className="dp-topaz-row-label"
                          onClick={() => setBgRemoveRowOpen((v) => !v)}
                        >
                          <Scissors size={13} className="dp-topaz-icon dp-icon-retouch" />
                          <span>Background Remove</span>
                        </button>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={isOpen}
                          disabled={!targetImageLayer}
                          className={`dp-topaz-switch ${isOpen ? 'on' : ''}`}
                          onClick={() => setBgRemoveRowOpen((v) => !v)}
                          aria-label="Toggle Background Remove"
                        />
                      </div>
                      {isOpen && (
                        <div className="dp-topaz-row-body" data-testid="desktop-bg-remove-card">
                          <div className="dp-pill-group full">
                            <button
                              type="button"
                              className="dp-pill-btn active"
                              disabled={!targetImageLayer || Boolean(bgRemovalStatus)}
                              onClick={onRemoveBackground}
                            >
                              <Scissors size={12} /> Remove BG
                            </button>
                            {targetImageLayer?.mask && (
                              <button
                                type="button"
                                className="dp-pill-btn"
                                onClick={() => onRemoveLayerMask(targetImageLayer.id)}
                              >
                                <RotateCcw size={12} /> Restore
                              </button>
                            )}
                          </div>

                          <div className="dp-backdrop-section" data-testid="bg-replace-picker">
                            <div className="dp-backdrop-head">
                              <span className="dp-backdrop-label">Replace Background</span>
                              <button
                                type="button"
                                className="dp-backdrop-upload-btn"
                                data-testid="bg-upload-btn"
                                onClick={() => customBgInputRef.current?.click()}
                              >
                                <Upload size={11} /> Upload
                              </button>
                              <input
                                ref={customBgInputRef}
                                type="file"
                                accept="image/*"
                                style={{ display: 'none' }}
                                onChange={handleCustomBackdropFile}
                              />
                            </div>

                            {/* Transparent + Solid Swatches + Custom Color */}
                            <div className="dp-backdrop-sublabel">Transparent &amp; Solid</div>
                            <div className="dp-swatch-row">
                              <button
                                type="button"
                                title="Transparent (Checkerboard)"
                                aria-label="Transparent Background"
                                className={`dp-swatch-btn checker ${transparentBackground ? 'active' : ''}`}
                                onClick={() => onReplaceBackdrop('transparent')}
                              />
                              {BACKDROP_SOLID_PRESETS.map((solid) => (
                                <button
                                  key={solid.id}
                                  type="button"
                                  title={solid.name}
                                  aria-label={solid.name}
                                  className={`dp-swatch-btn ${
                                    !transparentBackground &&
                                    !backgroundGradient.enabled &&
                                    backgroundColor.toLowerCase() === solid.color.toLowerCase()
                                      ? 'active'
                                      : ''
                                  }`}
                                  style={{ background: solid.color }}
                                  onClick={() => onReplaceBackdrop('solid', { color: solid.color })}
                                />
                              ))}
                              <label
                                className="dp-swatch-btn dp-swatch-color-picker"
                                title="Custom Solid Color"
                                style={{ background: customBgColor }}
                              >
                                <input
                                  type="color"
                                  value={customBgColor}
                                  aria-label="Custom Background Color"
                                  onChange={(e) => {
                                    setCustomBgColor(e.target.value);
                                    onReplaceBackdrop('solid', { color: e.target.value });
                                  }}
                                />
                                <Plus size={10} />
                              </label>
                            </div>

                            {/* Gradients */}
                            <div className="dp-backdrop-sublabel">Gradients</div>
                            <div className="dp-gradient-grid">
                              {BACKDROP_GRADIENT_PRESETS.map((grad) => (
                                <button
                                  key={grad.id}
                                  type="button"
                                  title={grad.name}
                                  className={`dp-grad-btn ${
                                    !transparentBackground &&
                                    backgroundGradient.enabled &&
                                    backgroundGradient.color1 === grad.color1 &&
                                    backgroundGradient.color2 === grad.color2
                                      ? 'active'
                                      : ''
                                  }`}
                                  style={{ background: grad.css }}
                                  onClick={() =>
                                    onReplaceBackdrop('gradient', {
                                      color1: grad.color1,
                                      color2: grad.color2,
                                    })
                                  }
                                >
                                  <span>{grad.name.split(' ')[0]}</span>
                                </button>
                              ))}
                            </div>

                            {/* Scenic / Studio Backdrops */}
                            <div className="dp-backdrop-sublabel">Scenic &amp; Studio</div>
                            <div className="dp-scenic-grid">
                              {BACKDROP_SCENIC_PRESETS.map((scenic) => (
                                <button
                                  key={scenic.id}
                                  type="button"
                                  title={scenic.name}
                                  className="dp-scenic-tile"
                                  onClick={() =>
                                    onReplaceBackdrop('stock', {
                                      stockUrl: scenic.url,
                                      stockTitle: scenic.name,
                                    })
                                  }
                                >
                                  <img
                                    src={scenic.url}
                                    alt=""
                                    className="dp-scenic-img"
                                    draggable={false}
                                  />
                                  <span className="dp-scenic-name">{scenic.name}</span>
                                </button>
                              ))}
                            </div>
                          </div>

                          <div className="dp-ai-status-slot" role="status" aria-live="polite">
                            {bgRemovalStatus ?? ''}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Row 7: Sky Replace */}
                {(() => {
                  const isOpen = skyReplaceRowOpen || Boolean(skyReplaceStatus) || Boolean(skyLayer);
                  return (
                    <div
                      className={`dp-topaz-row dp-topaz-tone-ai ${isOpen ? 'expanded' : ''}`}
                      data-testid="topaz-row-sky-replace"
                    >
                      <div className="dp-topaz-row-head">
                        <button
                          type="button"
                          className="dp-topaz-row-label"
                          onClick={() => setSkyReplaceRowOpen((v) => !v)}
                        >
                          <CloudSun size={13} className="dp-topaz-icon dp-icon-ai" />
                          <span>Sky Replace</span>
                        </button>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={isOpen}
                          disabled={!targetImageLayer}
                          className={`dp-topaz-switch ${isOpen ? 'on' : ''}`}
                          onClick={() => setSkyReplaceRowOpen((v) => !v)}
                          aria-label="Toggle Sky Replace"
                        />
                      </div>
                      {isOpen && (
                        <div className="dp-topaz-row-body" data-testid="desktop-sky-replace-card">
                          <div className="dp-backdrop-head">
                            <span className="dp-backdrop-label">
                              Sky Library ({SKY_PRESETS.length})
                            </span>
                            <button
                              type="button"
                              className="dp-backdrop-upload-btn"
                              data-testid="sky-upload-btn"
                              disabled={!targetImageLayer || Boolean(skyReplaceStatus)}
                              onClick={() => customSkyInputRef.current?.click()}
                            >
                              <Upload size={11} /> Custom Sky
                            </button>
                            <input
                              ref={customSkyInputRef}
                              type="file"
                              accept="image/*"
                              style={{ display: 'none' }}
                              onChange={handleCustomSkyFile}
                            />
                          </div>

                          {/* Mood Filter Pills */}
                          <div className="dp-sky-cats" role="tablist" aria-label="Sky Mood">
                            {SKY_CATEGORIES.map((cat) => (
                              <button
                                key={cat.id}
                                type="button"
                                role="tab"
                                aria-selected={skyCategory === cat.id}
                                className={`dp-sky-cat-btn ${skyCategory === cat.id ? 'active' : ''}`}
                                onClick={() => setSkyCategory(cat.id)}
                              >
                                {cat.label}
                              </button>
                            ))}
                          </div>

                          {/* Scrollable Multi-Row Sky Thumbnail Grid */}
                          <div className="dp-sky-grid" data-testid="sky-preset-grid">
                            {filteredSkyPresets.map((preset) => (
                              <button
                                key={preset.id}
                                type="button"
                                title={preset.name}
                                className={`dp-sky-tile ${
                                  skyLayer?.skyConfig?.presetId === preset.id ? 'active' : ''
                                }`}
                                disabled={!targetImageLayer || Boolean(skyReplaceStatus)}
                                onClick={() => {
                                  onSelectSkyPreset(preset);
                                  onReplaceSky(preset);
                                }}
                              >
                                <img
                                  src={preset.url}
                                  alt=""
                                  className="dp-sky-img"
                                  draggable={false}
                                />
                                <span className="dp-sky-name">{preset.name}</span>
                              </button>
                            ))}
                          </div>

                          <div className="dp-pill-group full">
                            <button
                              type="button"
                              className="dp-pill-btn active"
                              disabled={!targetImageLayer || Boolean(skyReplaceStatus)}
                              onClick={() => onReplaceSky()}
                            >
                              <CloudSun size={12} /> Replace Sky
                            </button>
                            {skyLayer && (
                              <button
                                type="button"
                                className="dp-pill-btn"
                                onClick={onRemoveSkyLayer}
                              >
                                <Trash2 size={12} /> Remove
                              </button>
                            )}
                          </div>
                          <div className="dp-ai-status-slot" role="status" aria-live="polite">
                            {skyReplaceStatus ?? ''}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}
                {/* Row 4: Lens Blur */}
                {onToggleLensBlur && (() => {
                  const isOpen = lensBlur.enabled || Boolean(lensBlurStatus);
                  return (
                    <div
                      className={`dp-topaz-row ${isOpen ? 'expanded' : ''}`}
                      data-testid="topaz-row-lens-blur"
                    >
                      <div className="dp-topaz-row-head">
                        <button
                          type="button"
                          className="dp-topaz-row-label"
                          disabled={!targetImageLayer || lensBlurBusy}
                          onClick={() => onToggleLensBlur(!lensBlur.enabled)}
                        >
                          <Aperture size={13} className="dp-topaz-icon dp-icon-adjust" />
                          <span>Lens Blur</span>
                        </button>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={lensBlur.enabled}
                          disabled={!targetImageLayer || lensBlurBusy}
                          className={`dp-topaz-switch ${lensBlur.enabled ? 'on' : ''}`}
                          onClick={() => onToggleLensBlur(!lensBlur.enabled)}
                          aria-label="Toggle Lens Blur"
                        />
                      </div>
                      {isOpen && (
                        <div className="dp-topaz-row-body" data-testid="desktop-lens-blur-card">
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
                              onDoubleClick={() => onUpdateLensBlur?.({ blurStrength: 45 })}
                              onChange={(e) =>
                                onUpdateLensBlur?.({ blurStrength: Number(e.target.value) })
                              }
                              className="dp-range"
                              style={{ '--dp-pct': `${lensBlur.blurStrength}%` } as React.CSSProperties}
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
                              onDoubleClick={() => onUpdateLensBlur?.({ focusDistance: 25 })}
                              onChange={(e) =>
                                onUpdateLensBlur?.({ focusDistance: Number(e.target.value) })
                              }
                              className="dp-range"
                              style={
                                { '--dp-pct': `${lensBlur.focusDistance}%` } as React.CSSProperties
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
                              onDoubleClick={() => onUpdateLensBlur?.({ focusRange: 25 })}
                              onChange={(e) =>
                                onUpdateLensBlur?.({ focusRange: Number(e.target.value) })
                              }
                              className="dp-range"
                              style={{ '--dp-pct': `${lensBlur.focusRange}%` } as React.CSSProperties}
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
                  );
                })()}

                {/* Row 4b: 3D Depth Relight (shares Depth Anything V2 cache with Lens Blur) */}
                {onToggleDepthRelight && (() => {
                  const isOpen = depthRelight.enabled || Boolean(depthRelightStatus);
                  return (
                    <div
                      className={`dp-topaz-row ${isOpen ? 'expanded' : ''}`}
                      data-testid="topaz-row-relight"
                    >
                      <div className="dp-topaz-row-head">
                        <button
                          type="button"
                          className="dp-topaz-row-label"
                          disabled={!targetImageLayer || depthRelightBusy}
                          onClick={() => onToggleDepthRelight(!depthRelight.enabled)}
                        >
                          <Sun size={13} className="dp-topaz-icon dp-icon-ai" />
                          <span>3D Relight</span>
                        </button>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={depthRelight.enabled}
                          disabled={!targetImageLayer || depthRelightBusy}
                          className={`dp-topaz-switch ${depthRelight.enabled ? 'on' : ''}`}
                          onClick={() => onToggleDepthRelight(!depthRelight.enabled)}
                          aria-label="Toggle 3D Relight"
                          data-testid="topaz-relight-toggle"
                        />
                      </div>
                      {isOpen && (
                        <div className="dp-topaz-row-body" data-testid="desktop-relight-card">
                          <div className="dp-relight-hint">
                            Drag the light pin on the canvas to position the 3D light source
                          </div>
                          <div className="dp-slider-row">
                            <div className="dp-slider-head">
                              <span className="dp-slider-label">Intensity</span>
                              <span className="dp-slider-val mono">
                                {Math.round(depthRelight.intensity)}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              value={depthRelight.intensity}
                              disabled={depthRelightBusy}
                              onDoubleClick={() =>
                                onUpdateDepthRelight?.({ intensity: DEFAULT_DEPTH_RELIGHT.intensity })
                              }
                              onChange={(e) =>
                                onUpdateDepthRelight?.({ intensity: Number(e.target.value) })
                              }
                              className="dp-range"
                              data-testid="relight-intensity-slider"
                              style={{ '--dp-pct': `${depthRelight.intensity}%` } as React.CSSProperties}
                            />
                          </div>
                          <div className="dp-slider-row">
                            <div className="dp-slider-head">
                              <span className="dp-slider-label">Depth Plane</span>
                              <span className="dp-slider-val mono">
                                {Math.round(depthRelight.lightDepth)}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              value={depthRelight.lightDepth}
                              disabled={depthRelightBusy}
                              onDoubleClick={() =>
                                onUpdateDepthRelight?.({
                                  lightDepth: DEFAULT_DEPTH_RELIGHT.lightDepth,
                                })
                              }
                              onChange={(e) =>
                                onUpdateDepthRelight?.({ lightDepth: Number(e.target.value) })
                              }
                              className="dp-range"
                              data-testid="relight-depth-slider"
                              style={{ '--dp-pct': `${depthRelight.lightDepth}%` } as React.CSSProperties}
                            />
                          </div>
                          <div className="dp-slider-row">
                            <div className="dp-slider-head">
                              <span className="dp-slider-label">Falloff / Radius</span>
                              <span className="dp-slider-val mono">
                                {Math.round(depthRelight.radius)}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={10}
                              max={100}
                              value={depthRelight.radius}
                              disabled={depthRelightBusy}
                              onDoubleClick={() =>
                                onUpdateDepthRelight?.({ radius: DEFAULT_DEPTH_RELIGHT.radius })
                              }
                              onChange={(e) =>
                                onUpdateDepthRelight?.({ radius: Number(e.target.value) })
                              }
                              className="dp-range"
                              data-testid="relight-radius-slider"
                              style={
                                {
                                  '--dp-pct': `${((depthRelight.radius - 10) / 90) * 100}%`,
                                } as React.CSSProperties
                              }
                            />
                          </div>
                          <div className="dp-slider-row">
                            <div className="dp-slider-head">
                              <span className="dp-slider-label">Ambient Balance</span>
                              <span className="dp-slider-val mono">
                                {depthRelight.ambientBalance > 0 ? '+' : ''}
                                {Math.round(depthRelight.ambientBalance)}
                              </span>
                            </div>
                            <input
                              type="range"
                              min={-50}
                              max={50}
                              value={depthRelight.ambientBalance}
                              disabled={depthRelightBusy}
                              onDoubleClick={() =>
                                onUpdateDepthRelight?.({
                                  ambientBalance: DEFAULT_DEPTH_RELIGHT.ambientBalance,
                                })
                              }
                              onChange={(e) =>
                                onUpdateDepthRelight?.({ ambientBalance: Number(e.target.value) })
                              }
                              className="dp-range"
                              data-testid="relight-ambient-slider"
                              style={
                                {
                                  '--dp-pct': `${depthRelight.ambientBalance + 50}%`,
                                } as React.CSSProperties
                              }
                            />
                          </div>
                          <div className="dp-relight-color-row">
                            <span className="dp-relight-color-label">Light Color</span>
                            <div className="dp-relight-swatches">
                              {RELIGHT_COLOR_PRESETS.map((preset) => (
                                <button
                                  key={preset.id}
                                  type="button"
                                  className={`dp-relight-preset ${
                                    depthRelight.lightColor.toLowerCase() === preset.hex.toLowerCase()
                                      ? 'active'
                                      : ''
                                  }`}
                                  style={{ backgroundColor: preset.hex }}
                                  title={preset.label}
                                  aria-label={`Light color ${preset.label}`}
                                  disabled={depthRelightBusy}
                                  data-testid={`relight-color-${preset.id}`}
                                  onClick={() => onUpdateDepthRelight?.({ lightColor: preset.hex })}
                                />
                              ))}
                              <input
                                type="color"
                                className="dp-relight-color-input"
                                value={depthRelight.lightColor}
                                disabled={depthRelightBusy}
                                aria-label="Custom light color"
                                title="Custom light color"
                                onChange={(e) =>
                                  onUpdateDepthRelight?.({ lightColor: e.target.value })
                                }
                              />
                            </div>
                          </div>
                          <div className="dp-pill-group full">
                            <button
                              type="button"
                              className="dp-pill-btn"
                              disabled={depthRelightBusy}
                              onClick={onResetDepthRelight}
                            >
                              <RotateCcw size={12} /> Reset
                            </button>
                            <button
                              type="button"
                              className="dp-pill-btn active"
                              disabled={depthRelightBusy}
                              onClick={onApplyDepthRelight}
                              data-testid="relight-apply-btn"
                            >
                              <Check size={12} /> Apply
                            </button>
                          </div>
                          <div
                            className="dp-ai-status-slot"
                            role="status"
                            aria-live="polite"
                            data-testid="relight-status"
                          >
                            {depthRelightStatus ?? ''}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}

                    </div>
                  </div>
                  <div className="dp-ai-group" data-testid="ai-group-retouch">
                    <div className="dp-ai-group-label">Retouch / Generative</div>
                    <div className="dp-topaz-rows">
                {/* Row 3: Object Remove */}
                {(() => {
                  const isOpen =
                    activeTool === 'spot-heal' ||
                    Boolean(objectRemovalStatus) ||
                    hasSmartSelectMask;
                  return (
                    <div
                      className={`dp-topaz-row ${isOpen ? 'expanded' : ''}`}
                      data-testid="topaz-row-object-remove"
                    >
                      <div className="dp-topaz-row-head">
                        <button
                          type="button"
                          className="dp-topaz-row-label"
                          onClick={() =>
                            onSelectTool(activeTool === 'spot-heal' ? 'select' : 'spot-heal')
                          }
                        >
                          <Wand2 size={13} className="dp-topaz-icon dp-icon-retouch" />
                          <span>Object Remove</span>
                        </button>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={isOpen}
                          disabled={!targetImageLayer}
                          className={`dp-topaz-switch ${isOpen ? 'on' : ''}`}
                          onClick={() =>
                            onSelectTool(activeTool === 'spot-heal' ? 'select' : 'spot-heal')
                          }
                          aria-label="Toggle Object Remove"
                        />
                      </div>
                      {isOpen && (
                        <div className="dp-topaz-row-body" data-testid="desktop-object-removal-card">
                          {onChangeObjectRemovalMode && (
                            <div
                              className="dp-pill-group full"
                              role="group"
                              aria-label="Object Removal Mode"
                            >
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
                          {onChangeObjectRemovalOp && (
                            <div
                              className="dp-pill-group full"
                              role="group"
                              aria-label="Object Removal Operation"
                            >
                              <button
                                type="button"
                                data-testid="obj-remove-op-add"
                                className={`dp-pill-btn ${objectRemovalOp === 'add' ? 'active' : ''}`}
                                onClick={() => {
                                  if (activeTool !== 'spot-heal') onSelectTool('spot-heal');
                                  onChangeObjectRemovalOp('add');
                                }}
                              >
                                <Plus size={12} /> Add
                              </button>
                              <button
                                type="button"
                                data-testid="obj-remove-op-subtract"
                                className={`dp-pill-btn ${objectRemovalOp === 'subtract' ? 'active' : ''}`}
                                onClick={() => {
                                  if (activeTool !== 'spot-heal') onSelectTool('spot-heal');
                                  onChangeObjectRemovalOp('subtract');
                                }}
                              >
                                <Minus size={12} /> Subtract
                              </button>
                            </div>
                          )}
                          {objectRemovalMode === 'brush' && (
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
                                onDoubleClick={() => onUpdateBrushSettings({ size: 28 })}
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
                              <span className="dp-topaz-desc">
                                {objectRemovalMode === 'click'
                                  ? 'Click to add · Subtract or Alt+Click to exclude'
                                  : 'Paint over object to mask · Subtract to refine edges'}
                              </span>
                            )}
                          </div>
                          <div
                            className="dp-ai-status-slot"
                            role="status"
                            aria-live="polite"
                            data-testid="object-removal-status"
                          >
                            {objectRemovalStatus ?? ''}
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })()}

                {/* Row 5: Background Extend */}
                {onToggleExpand && onSelectExpandPreset && onApplyExpand && onCancelExpand && (() => {
                  const isOpen = expandActive || Boolean(expandStatus);
                  return (
                    <div
                      className={`dp-topaz-row ${isOpen ? 'expanded' : ''}`}
                      data-testid="topaz-row-bg-extend"
                    >
                      <div className="dp-topaz-row-head">
                        <button
                          type="button"
                          className="dp-topaz-row-label"
                          disabled={expandBusy || !targetImageLayer}
                          onClick={() => onToggleExpand(!expandActive)}
                        >
                          <Maximize2 size={13} className="dp-topaz-icon dp-icon-crop" />
                          <span>Background Extend</span>
                        </button>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={expandActive}
                          disabled={expandBusy || !targetImageLayer}
                          className={`dp-topaz-switch ${expandActive ? 'on' : ''}`}
                          onClick={() => onToggleExpand(!expandActive)}
                          aria-label="Toggle Background Extend"
                          data-testid="desktop-expand-toggle"
                        />
                      </div>
                      {isOpen && (
                        <div className="dp-topaz-row-body" data-testid="desktop-expand-card">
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
                          <p className="dp-topaz-desc">
                            Best for skies, walls &amp; simple backdrops.
                          </p>
                          <div
                            className="dp-ai-status-slot"
                            role="status"
                            aria-live="polite"
                            data-testid="expand-status"
                          >
                            {expandStatus ??
                              (expandActive && expandPadding && targetImageLayer
                                ? `${targetImageLayer.naturalWidth + expandPadding.left + expandPadding.right} × ${targetImageLayer.naturalHeight + expandPadding.top + expandPadding.bottom}px`
                                : '')}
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
                      )}
                    </div>
                  );
                })()}

                    </div>
                  </div>
                </div>
              )}

              {/* Flyout: Light & Color */}
              {leftFlyout === 'light-color' && (
                <div className="dp-cards-stack">
                  <div className="dp-card" data-testid="left-light-card">
                    <button
                      type="button"
                      className="dp-card-head clickable"
                      onClick={() => setColorSections((s) => ({ ...s, light: !s.light }))}
                    >
                      <span className="dp-card-title">Light</span>
                      {colorSections.light ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                    </button>
                    {colorSections.light && (
                      <div className="dp-card-body">{LIGHT_SLIDERS.map(renderSlider)}</div>
                    )}
                  </div>

                  <div className="dp-card" data-testid="left-color-card">
                    <button
                      type="button"
                      className="dp-card-head clickable"
                      onClick={() => setColorSections((s) => ({ ...s, color: !s.color }))}
                    >
                      <span className="dp-card-title">Color &amp; White Balance</span>
                      {colorSections.color ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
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
                            <Pipette size={12} />
                          </button>
                        </div>
                        {COLOR_SLIDERS.map(renderSlider)}
                      </div>
                    )}
                  </div>

                  <div className="dp-card">
                    <button
                      type="button"
                      className="dp-card-head clickable"
                      onClick={() => setColorSections((s) => ({ ...s, curves: !s.curves }))}
                    >
                      <span className="dp-card-title">Tone Curve</span>
                      {colorSections.curves ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                    </button>
                    {colorSections.curves && (
                      <div className="dp-card-body">
                        <ToneCurveEditor
                          curve={adj.toneCurve}
                          onBeginEdit={onBeginEdit}
                          onCommitEdit={onCommitEdit}
                          onChange={(next: ToneCurveData) => onChangeAdjustment('toneCurve', next)}
                        />
                      </div>
                    )}
                  </div>

                  <div className="dp-card">
                    <button
                      type="button"
                      className="dp-card-head clickable"
                      onClick={() => setColorSections((s) => ({ ...s, grading: !s.grading }))}
                    >
                      <span className="dp-card-title">HSL &amp; Color Grading</span>
                      {colorSections.grading ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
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
                                onDoubleClick={() => {
                                  onBeginEdit();
                                  const nextMap = {
                                    ...createDefaultHslMixer(),
                                    ...(adj.hsl ?? {}),
                                    [activeHslChannel]: {
                                      ...hslMap[activeHslChannel],
                                      [prop]: 0,
                                    },
                                  };
                                  onChangeAdjustment('hsl', nextMap);
                                }}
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
                          onCommitEdit={onCommitEdit}
                          onChange={(next) => onChangeAdjustment('colorGrading', next)}
                        />
                      </div>
                    )}
                  </div>

                  {/* Point Color (Lightroom-style targeted color shift) */}
                  <div className="dp-card" data-testid="point-color-card">
                    <button
                      type="button"
                      className="dp-card-head clickable"
                      data-testid="point-color-toggle"
                      onClick={() =>
                        setColorSections((s) => ({ ...s, pointColor: !s.pointColor }))
                      }
                    >
                      <span className="dp-card-title">Point Color</span>
                      {colorSections.pointColor ? (
                        <ChevronDown size={12} />
                      ) : (
                        <ChevronRight size={12} />
                      )}
                    </button>
                    {colorSections.pointColor &&
                      (() => {
                        const pc = adj.pointColor ?? DEFAULT_POINT_COLOR;
                        const [tr, tg, tb] = pc.targetRgb;
                        const beforeHex = `rgb(${Math.round(tr * 255)}, ${Math.round(
                          tg * 255,
                        )}, ${Math.round(tb * 255)})`;

                        // Compute approximate shifted after-swatch in HSL for live visual feedback
                        const maxC = Math.max(tr, tg, tb);
                        const minC = Math.min(tr, tg, tb);
                        const l0 = (maxC + minC) * 0.5;
                        const d0 = maxC - minC;
                        const s0 =
                          d0 < 1e-4
                            ? 0
                            : l0 > 0.5
                              ? d0 / (2 - maxC - minC)
                              : d0 / (maxC + minC);
                        let h0 = 0;
                        if (d0 >= 1e-4) {
                          if (maxC === tr) h0 = ((tg - tb) / d0 + (tg < tb ? 6 : 0)) * 60;
                          else if (maxC === tg) h0 = ((tb - tr) / d0 + 2) * 60;
                          else h0 = ((tr - tg) / d0 + 4) * 60;
                        }
                        const nextH = (((h0 + pc.hueShift) % 360) + 360) % 360;
                        const nextS = Math.max(
                          0,
                          Math.min(
                            1,
                            s0 * (1 + pc.saturationShift / 100) +
                              (pc.saturationShift > 0 ? (pc.saturationShift / 100) * 0.12 : 0),
                          ),
                        );
                        const nextL = Math.max(
                          0,
                          Math.min(1, l0 + (pc.luminanceShift / 100) * 0.38),
                        );
                        const afterHsl = `hsl(${Math.round(nextH)}, ${Math.round(
                          nextS * 100,
                        )}%, ${Math.round(nextL * 100)}%)`;

                        const updatePc = (patch: Partial<typeof pc>) => {
                          onChangeAdjustment('pointColor', {
                            ...pc,
                            enabled: true,
                            ...patch,
                          });
                        };

                        return (
                          <div className="dp-card-body">
                            <div className="dp-point-color-head">
                              <button
                                type="button"
                                className={`dp-pill-btn ${
                                  activeTool === 'point-color-eyedropper' ? 'active' : ''
                                }`}
                                data-testid="point-color-eyedropper-btn"
                                onClick={() =>
                                  onSelectTool(
                                    activeTool === 'point-color-eyedropper'
                                      ? 'select'
                                      : 'point-color-eyedropper',
                                  )
                                }
                                title="Click any pixel on the photo to target its color"
                              >
                                <Pipette size={11} />
                                <span>
                                  {activeTool === 'point-color-eyedropper'
                                    ? 'Click Photo...'
                                    : 'Pick Color'}
                                </span>
                              </button>

                              <div
                                className="dp-pc-swatch-pair"
                                title="Target color (Before → After)"
                                data-testid="point-color-swatch"
                              >
                                <span
                                  className="dp-pc-swatch"
                                  style={{ background: beforeHex }}
                                />
                                <span className="dp-pc-arrow">→</span>
                                <span
                                  className="dp-pc-swatch"
                                  style={{ background: afterHsl }}
                                />
                              </div>

                              <button
                                type="button"
                                className="dp-icon-xs"
                                title="Reset Point Color"
                                aria-label="Reset Point Color"
                                onClick={() => {
                                  onBeginEdit();
                                  onChangeAdjustment('pointColor', { ...DEFAULT_POINT_COLOR });
                                }}
                              >
                                <RotateCcw size={11} />
                              </button>
                            </div>

                            {(
                              [
                                {
                                  key: 'hueShift',
                                  label: 'Hue Shift',
                                  min: -180,
                                  max: 180,
                                  val: pc.hueShift,
                                  fmt: `${pc.hueShift > 0 ? '+' : ''}${pc.hueShift}°`,
                                },
                                {
                                  key: 'saturationShift',
                                  label: 'Saturation Shift',
                                  min: -100,
                                  max: 100,
                                  val: pc.saturationShift,
                                  fmt: `${pc.saturationShift > 0 ? '+' : ''}${pc.saturationShift}`,
                                },
                                {
                                  key: 'luminanceShift',
                                  label: 'Luminance Shift',
                                  min: -100,
                                  max: 100,
                                  val: pc.luminanceShift,
                                  fmt: `${pc.luminanceShift > 0 ? '+' : ''}${pc.luminanceShift}`,
                                },
                                {
                                  key: 'range',
                                  label: 'Range',
                                  min: 10,
                                  max: 100,
                                  val: pc.range,
                                  fmt: `${pc.range}`,
                                },
                              ] as const
                            ).map((sl) => (
                              <div key={sl.key} className="dp-slider-row">
                                <div className="dp-slider-head">
                                  <span className="dp-slider-label">{sl.label}</span>
                                  <span className="dp-slider-val mono">{sl.fmt}</span>
                                </div>
                                <input
                                  type="range"
                                  min={sl.min}
                                  max={sl.max}
                                  value={sl.val}
                                  data-testid={`point-color-${sl.key}`}
                                  onPointerDown={onBeginEdit}
                                  onDoubleClick={() => {
                                    onBeginEdit();
                                    updatePc({
                                      [sl.key]: sl.key === 'range' ? 50 : 0,
                                    });
                                  }}
                                  onChange={(e) =>
                                    updatePc({ [sl.key]: Number(e.target.value) })
                                  }
                                  className="dp-range"
                                  style={
                                    {
                                      '--dp-pct': `${
                                        ((sl.val - sl.min) / (sl.max - sl.min)) * 100
                                      }%`,
                                    } as React.CSSProperties
                                  }
                                />
                              </div>
                            ))}
                          </div>
                        );
                      })()}
                  </div>

                  <div className="dp-quick-actions-row">
                    <button
                      type="button"
                      className="dp-secondary-btn"
                      onClick={() => onCopySettings?.(copyMask)}
                      disabled={!targetImageLayer}
                      title="Copy Settings (Ctrl/Cmd+Shift+C)"
                    >
                      <Copy size={12} /> Copy
                    </button>
                    <button
                      type="button"
                      className="dp-secondary-btn"
                      onClick={() => onPasteSettings?.()}
                      disabled={!targetImageLayer || !hasCopiedEdits}
                      title="Paste Settings (Ctrl/Cmd+Shift+V)"
                    >
                      <ClipboardPaste size={12} /> Paste
                    </button>
                  </div>

                  <div className="dp-quick-actions-row">
                    <button
                      type="button"
                      className="dp-secondary-btn"
                      onClick={onAutoFix}
                      disabled={!targetImageLayer}
                    >
                      <Wand2 size={12} /> Auto-Tone
                    </button>
                    <button
                      type="button"
                      className="dp-secondary-btn"
                      onClick={onResetAdjustments}
                      disabled={!targetImageLayer}
                    >
                      <RotateCcw size={12} /> Reset
                    </button>
                  </div>
                </div>
              )}

              {/* Flyout: Effects & Detail */}
              {leftFlyout === 'effects-detail' && (
                <div className="dp-cards-stack">
                  <div className="dp-card" data-testid="left-effects-card">
                    <button
                      type="button"
                      className="dp-card-head clickable"
                      onClick={() => setColorSections((s) => ({ ...s, effects: !s.effects }))}
                    >
                      <span className="dp-card-title">Effects</span>
                      {colorSections.effects ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                    </button>
                    {colorSections.effects && (
                      <div className="dp-card-body">{EFFECTS_SLIDERS.map(renderSlider)}</div>
                    )}
                  </div>

                  <div className="dp-card" data-testid="photo-creative-effects-card">
                    <button
                      type="button"
                      className="dp-card-head clickable"
                      onClick={() => setColorSections((s) => ({ ...s, creative: !s.creative }))}
                    >
                      <span className="dp-card-title">Creative Effects</span>
                      {colorSections.creative ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                    </button>
                    {colorSections.creative && (
                      <div className="dp-card-body">{CREATIVE_SLIDERS.map(renderSlider)}</div>
                    )}
                  </div>

                  <div className="dp-card" data-testid="left-detail-card">
                    <button
                      type="button"
                      className="dp-card-head clickable"
                      onClick={() => setColorSections((s) => ({ ...s, detail: !s.detail }))}
                    >
                      <span className="dp-card-title">Detail</span>
                      {colorSections.detail ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                    </button>
                    {colorSections.detail && (
                      <div className="dp-card-body">{DETAIL_SLIDERS.map(renderSlider)}</div>
                    )}
                  </div>
                </div>
              )}

              {/* Flyout: Lightroom-Style Presets Panel */}
              {leftFlyout === 'presets' && (
                <div className="lr-presets-panel" data-testid="photo-presets-panel">
                  {/* Header row: Presets | + (Save Preset) & ... (Overflow Menu) */}
                  <div className="lr-presets-header">
                    <span className="lr-presets-title">Presets</span>
                    <div className="lr-presets-head-actions">
                      {onSaveCustomPreset && (
                        <button
                          type="button"
                          className={`lr-presets-icon-btn ${savePresetOpen ? 'active' : ''}`}
                          data-testid="save-preset-btn"
                          disabled={!targetImageLayer}
                          onClick={() => {
                            setPresetMenuOpen(false);
                            setSavePresetOpen((v) => !v);
                            setSavePresetName('');
                            setSavePresetGroup('User Presets');
                          }}
                          title="Save current edit as preset"
                          aria-label="Save Preset"
                        >
                          <Plus size={15} />
                        </button>
                      )}
                      <div className="lr-presets-menu-anchor">
                        <button
                          type="button"
                          className={`lr-presets-icon-btn ${presetMenuOpen ? 'active' : ''}`}
                          data-testid="presets-overflow-btn"
                          onClick={() => setPresetMenuOpen((v) => !v)}
                          title="Preset options"
                          aria-label="Preset options"
                          aria-expanded={presetMenuOpen}
                        >
                          <MoreHorizontal size={15} />
                        </button>
                        {presetMenuOpen && (
                          <div className="lr-presets-overflow-menu" role="menu">
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setPresetMenuOpen(false);
                                cubeInputRef.current?.click();
                              }}
                            >
                              Import .cube 3D LUT…
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setPresetSortAz((v) => !v);
                                setPresetMenuOpen(false);
                              }}
                            >
                              {presetSortAz ? 'Sort: Default Order' : 'Sort: Name (A–Z)'}
                            </button>
                            <button
                              type="button"
                              role="menuitem"
                              onClick={() => {
                                setPresetSearchOpen((v) => !v);
                                if (presetSearchOpen) setPresetSearch('');
                                setPresetMenuOpen(false);
                              }}
                            >
                              {presetSearchOpen ? 'Hide Search' : 'Search Presets…'}
                            </button>
                            {targetImageLayer?.activeLut && (
                              <button
                                type="button"
                                role="menuitem"
                                onClick={() => {
                                  onClearActiveLut();
                                  setPresetMenuOpen(false);
                                }}
                              >
                                Reset Active Preset
                              </button>
                            )}
                          </div>
                        )}
                      </div>
                    </div>
                  </div>

                  {/* Underline Tabs: Recommended | Premium | Yours */}
                  <div className="lr-presets-tabs" role="tablist" aria-label="Preset collections">
                    {(
                      [
                        { id: 'recommended', label: 'Recommended' },
                        { id: 'premium', label: 'Premium' },
                        { id: 'yours', label: 'Yours' },
                      ] as const
                    ).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        role="tab"
                        aria-selected={presetTab === tab.id}
                        data-testid={`presets-tab-${tab.id}`}
                        className={`lr-presets-tab ${presetTab === tab.id ? 'active' : ''}`}
                        onClick={() => setPresetTab(tab.id)}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  {/* Optional Inline Save Preset Popover */}
                  {savePresetOpen && onSaveCustomPreset && (
                    <form
                      className="dp-save-preset-popover lr-presets-save-box"
                      data-testid="save-preset-popover"
                      onSubmit={(e) => {
                        e.preventDefault();
                        const trimmed = savePresetName.trim();
                        if (!trimmed) return;
                        onSaveCustomPreset({
                          name: trimmed,
                          group: savePresetGroup.trim() || 'User Presets',
                        });
                        setSavePresetOpen(false);
                        setSavePresetName('');
                        setSavePresetGroup('User Presets');
                        setPresetTab('yours');
                        setOpenGroups((prev) => ({ ...prev, 'my-presets': true }));
                      }}
                    >
                      <label className="dp-save-preset-field">
                        <span>Preset Name</span>
                        <input
                          type="text"
                          value={savePresetName}
                          onChange={(e) => setSavePresetName(e.target.value)}
                          placeholder="e.g. Golden Street Look"
                          required
                          autoFocus
                          maxLength={48}
                          className="dp-save-preset-input"
                          data-testid="save-preset-name-input"
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                              e.stopPropagation();
                              setSavePresetOpen(false);
                            }
                          }}
                        />
                      </label>
                      <label className="dp-save-preset-field">
                        <span>Category / Group</span>
                        <input
                          type="text"
                          value={savePresetGroup}
                          onChange={(e) => setSavePresetGroup(e.target.value)}
                          placeholder="User Presets"
                          maxLength={32}
                          className="dp-save-preset-input"
                          data-testid="save-preset-group-input"
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                              e.stopPropagation();
                              setSavePresetOpen(false);
                            }
                          }}
                        />
                      </label>
                      <div className="dp-save-preset-actions">
                        <button
                          type="button"
                          className="dp-save-preset-cancel"
                          onClick={() => setSavePresetOpen(false)}
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          className="dp-save-preset-confirm"
                          disabled={!savePresetName.trim()}
                          data-testid="save-preset-confirm-btn"
                        >
                          Save
                        </button>
                      </div>
                    </form>
                  )}

                  {/* Optional Search Bar */}
                  {presetSearchOpen && (
                    <div className="dp-search-wrap lr-presets-search">
                      <Search size={12} className="dp-search-icon" />
                      <input
                        type="text"
                        className="dp-search-input"
                        value={presetSearch}
                        onChange={(e) => setPresetSearch(e.target.value)}
                        placeholder="Search presets…"
                        aria-label="Search presets"
                        autoFocus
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
                  )}

                  {/* Active Preset Amount Slider */}
                  {targetImageLayer?.activeLut && (
                    <div className="dp-active-preset-bar lr-presets-active-bar">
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

                  {/* Collapsible Groups & 2-Column Live Thumbnail Overlay Grid */}
                  <div
                    className="lr-presets-groups"
                    onMouseLeave={() => schedulePresetPreview(null)}
                  >
                    {presetGroups.map((group) => {
                      const isOpen = openGroups[group.id] ?? true;
                      return (
                        <div key={group.id} className="lr-preset-group">
                          <button
                            type="button"
                            className="lr-preset-group-head"
                            onClick={() =>
                              setOpenGroups((prev) => ({
                                ...prev,
                                [group.id]: !(prev[group.id] ?? true),
                              }))
                            }
                            aria-expanded={isOpen}
                          >
                            {isOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                            <span>{group.label}</span>
                          </button>

                          {isOpen && (
                            <div className="lr-preset-tile-grid">
                              {group.items.length === 0 ? (
                                <div className="dp-preset-empty">
                                  {group.id === 'my-presets'
                                    ? 'Click + to save your current edit or … to import a .cube LUT.'
                                    : 'No matching presets'}
                                </div>
                              ) : (
                                group.items.map((preset) => {
                                  const isActive = targetImageLayer?.activeLut?.id === preset.id;
                                  const thumb = presetThumbs[preset.id];
                                  const isCustom = !preset.isBuiltIn;
                                  const isRenaming = renamingPresetId === preset.id;
                                  return (
                                    <div
                                      key={preset.id}
                                      className={`lr-preset-tile ${isActive ? 'active' : ''}`}
                                      data-testid={`preset-item-${preset.id}`}
                                      onMouseEnter={() => {
                                        if (!isRenaming) schedulePresetPreview(preset);
                                      }}
                                      onMouseLeave={() => schedulePresetPreview(null)}
                                    >
                                      <button
                                        type="button"
                                        className="lr-preset-tile-btn"
                                        onClick={() => {
                                          if (isRenaming) return;
                                          schedulePresetPreview(null);
                                          onApplyColorPreset(preset);
                                        }}
                                        title={preset.description || preset.name}
                                      >
                                        {thumb ? (
                                          <img
                                            src={thumb}
                                            alt=""
                                            className="lr-preset-tile-img"
                                            draggable={false}
                                          />
                                        ) : (
                                          <span
                                            className="lr-preset-tile-img"
                                            style={{
                                              background: `linear-gradient(135deg, ${preset.swatch[0]}, ${preset.swatch[1]} 55%, ${preset.swatch[2]})`,
                                            }}
                                          />
                                        )}
                                        <span className="lr-preset-tile-scrim" aria-hidden="true" />
                                        {preset.cubeLut && (
                                          <em className="dp-preset-lut-pill mono">LUT</em>
                                        )}
                                        {isActive && (
                                          <span
                                            className="dp-preset-check-pill"
                                            aria-hidden="true"
                                          >
                                            <Check size={9} />
                                          </span>
                                        )}
                                        {!isRenaming && (
                                          <span className="lr-preset-tile-label">
                                            {preset.name}
                                          </span>
                                        )}
                                      </button>

                                      {isRenaming && (
                                        <form
                                          className="lr-preset-rename-overlay"
                                          onSubmit={(e) => {
                                            e.preventDefault();
                                            const trimmed = renamingPresetName.trim();
                                            if (trimmed && onRenameCustomPreset) {
                                              onRenameCustomPreset(preset.id, trimmed);
                                            }
                                            setRenamingPresetId(null);
                                          }}
                                        >
                                          <input
                                            type="text"
                                            className="dp-preset-rename-input"
                                            value={renamingPresetName}
                                            onChange={(e) =>
                                              setRenamingPresetName(e.target.value)
                                            }
                                            autoFocus
                                            maxLength={48}
                                            onKeyDown={(e) => {
                                              if (e.key === 'Escape') {
                                                e.stopPropagation();
                                                setRenamingPresetId(null);
                                              }
                                            }}
                                            onBlur={() => {
                                              const trimmed = renamingPresetName.trim();
                                              if (
                                                trimmed &&
                                                trimmed !== preset.name &&
                                                onRenameCustomPreset
                                              ) {
                                                onRenameCustomPreset(preset.id, trimmed);
                                              }
                                              setRenamingPresetId(null);
                                            }}
                                          />
                                        </form>
                                      )}

                                      {isCustom && !isRenaming && (
                                        <div className="dp-preset-card-actions">
                                          {onRenameCustomPreset && (
                                            <button
                                              type="button"
                                              className="dp-preset-mini-action"
                                              onClick={(e) => {
                                                e.stopPropagation();
                                                setRenamingPresetId(preset.id);
                                                setRenamingPresetName(preset.name);
                                              }}
                                              title={`Rename "${preset.name}"`}
                                              aria-label={`Rename ${preset.name}`}
                                            >
                                              <Pencil size={10} />
                                            </button>
                                          )}
                                          <button
                                            type="button"
                                            className="dp-preset-mini-action danger"
                                            onClick={(e) => {
                                              e.stopPropagation();
                                              onDeleteCustomPreset(preset.id);
                                            }}
                                            title={`Delete "${preset.name}"`}
                                            aria-label={`Delete ${preset.name}`}
                                          >
                                            <Trash2 size={10} />
                                          </button>
                                        </div>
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
                </div>
              )}

              {/* Flyout: Layers & Nested Masks */}
              {leftFlyout === 'layers' && (
                <div className="dp-cards-stack">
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
                          <Icon size={12} />
                          <span>{label}</span>
                        </button>
                      ))}
                    </div>
                    <div
                      className="dp-ai-status-slot"
                      role="status"
                      aria-live="polite"
                      data-testid="part-mask-status"
                    >
                      {partMaskStatus ?? ''}
                    </div>
                  </div>

                  <div className="dp-card" data-testid="photo-nested-masks-tree">
                    <div className="dp-card-head">
                      <span className="dp-card-title">Layers &amp; Nested Masks</span>
                      <span className="dp-group-count">{layers.length}</span>
                    </div>
                    <div className="dp-layers-tree">
                      {topDownLayers.map((layer) => {
                        const selectedTarget =
                          selectedMaskId && targetImageLayer
                            ? ({
                                type: 'mask',
                                layerId: targetImageLayer.id,
                                maskId: selectedMaskId,
                              } as const)
                            : selectedLayerId
                              ? ({ type: 'layer', id: selectedLayerId } as const)
                              : null;
                        const isSel =
                          selectedTarget?.type === 'layer' && selectedTarget.id === layer.id;
                        const nestedMasks =
                          layer.kind === 'image' ? (layer.localMasks ?? []) : [];
                        return (
                          <div key={layer.id} className="dp-layer-branch">
                            <div
                              className={`dp-layer-row ${isSel ? 'active' : ''}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                onSelectLayer(layer.id);
                              }}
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
                                  const isMaskSel =
                                    selectedTarget?.type === 'mask' &&
                                    selectedTarget.layerId === layer.id &&
                                    selectedTarget.maskId === mask.id;
                                  const isRenaming = renamingMaskId === mask.id;
                                  return (
                                    <div
                                      key={mask.id}
                                      className={`dp-nested-mask-row ${isMaskSel ? 'active' : ''}`}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onSelectMask(mask.id, layer.id);
                                      }}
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
                                      {isRenaming ? (
                                        <input
                                          type="text"
                                          className="dp-inline-rename-input"
                                          value={renamingMaskValue}
                                          autoFocus
                                          onClick={(e) => e.stopPropagation()}
                                          onChange={(e) => setRenamingMaskValue(e.target.value)}
                                          onBlur={() => {
                                            const trimmed = renamingMaskValue.trim();
                                            if (trimmed && trimmed !== mask.name) {
                                              onUpdateMask(mask.id, { name: trimmed }, true, layer.id);
                                            }
                                            setRenamingMaskId(null);
                                          }}
                                          onKeyDown={(e) => {
                                            e.stopPropagation();
                                            if (e.key === 'Enter') {
                                              const trimmed = renamingMaskValue.trim();
                                              if (trimmed && trimmed !== mask.name) {
                                                onUpdateMask(mask.id, { name: trimmed }, true, layer.id);
                                              }
                                              setRenamingMaskId(null);
                                            } else if (e.key === 'Escape') {
                                              setRenamingMaskId(null);
                                            }
                                          }}
                                        />
                                      ) : (
                                        <span
                                          className="dp-nested-mask-name"
                                          title="Double-click to rename mask"
                                          onDoubleClick={(e) => {
                                            e.stopPropagation();
                                            setRenamingMaskId(mask.id);
                                            setRenamingMaskValue(mask.name);
                                          }}
                                        >
                                          {mask.name}
                                        </span>
                                      )}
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
                        {/* Show Mask Overlay (O) + Red / B&W Style Toggle */}
                        <div className="dp-row-between" style={{ marginBottom: 6 }}>
                          <label
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: 5,
                              fontSize: 11,
                              color: '#d4d4d8',
                              cursor: 'pointer',
                            }}
                          >
                            <input
                              type="checkbox"
                              checked={showMaskOverlay}
                              onChange={onToggleMaskOverlay}
                              data-testid="mask-show-overlay-checkbox"
                            />
                            <span>Show Overlay (O)</span>
                          </label>
                          {onChangeMaskOverlayStyle && (
                            <div className="dp-pill-group">
                              <button
                                type="button"
                                className={`dp-pill-btn ${maskOverlayStyle === 'rubylith' ? 'active' : ''}`}
                                onClick={() => onChangeMaskOverlayStyle('rubylith')}
                                style={{ padding: '0 6px', height: 22, fontSize: 10 }}
                              >
                                Red
                              </button>
                              <button
                                type="button"
                                className={`dp-pill-btn ${maskOverlayStyle === 'bw' ? 'active' : ''}`}
                                onClick={() => onChangeMaskOverlayStyle('bw')}
                                style={{ padding: '0 6px', height: 22, fontSize: 10 }}
                                data-testid="mask-overlay-bw-btn"
                              >
                                B&amp;W
                              </button>
                            </div>
                          )}
                        </div>

                        {/* Lightroom Color Range Controls */}
                        {activeLocalMask.kind === 'color' && (
                          <div
                            data-testid="color-range-controls"
                            style={{
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 8,
                              paddingBottom: 8,
                              marginBottom: 4,
                              borderBottom: '1px solid rgba(255,255,255,0.08)',
                            }}
                          >
                            <div className="dp-pill-group full">
                              <button
                                type="button"
                                data-testid="color-range-add-picker"
                                className={`dp-pill-btn ${
                                  activeTool === 'mask-color-picker' && colorSampleMode === 'add'
                                    ? 'active'
                                    : ''
                                }`}
                                onClick={() => {
                                  onChangeColorSampleMode?.('add');
                                  onSelectTool('mask-color-picker');
                                }}
                                title="Click or drag box on photo to add target color (up to 5)"
                              >
                                <Pipette size={11} /> + Sample
                              </button>
                              <button
                                type="button"
                                data-testid="color-range-sub-picker"
                                className={`dp-pill-btn ${
                                  activeTool === 'mask-color-picker' && colorSampleMode === 'subtract'
                                    ? 'active'
                                    : ''
                                }`}
                                onClick={() => {
                                  onChangeColorSampleMode?.('subtract');
                                  onSelectTool('mask-color-picker');
                                }}
                                title="Click or drag box on photo to exclude spill color"
                              >
                                <Minus size={11} /> - Exclude
                              </button>
                            </div>

                            {/* Sampled L*a*b* Swatches */}
                            {(activeLocalMask.colorSamples?.length ?? 0) > 0 && (
                              <div
                                data-testid="color-range-swatches"
                                style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}
                              >
                                {(activeLocalMask.colorSamples ?? []).map((sample) => (
                                  <button
                                    key={sample.id}
                                    type="button"
                                    title={`${sample.mode === 'add' ? '+' : '-'} L*=${Math.round(sample.lab[0])} a*=${Math.round(sample.lab[1])} b*=${Math.round(sample.lab[2])} (click to remove)`}
                                    onClick={() => {
                                      const remaining = (activeLocalMask.colorSamples ?? []).filter(
                                        (s) => s.id !== sample.id,
                                      );
                                      onUpdateMask(
                                        activeLocalMask.id,
                                        { colorSamples: remaining },
                                        true,
                                      );
                                    }}
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: 3,
                                      height: 20,
                                      padding: '0 5px',
                                      borderRadius: 4,
                                      border:
                                        sample.mode === 'subtract'
                                          ? '1px solid #fb7185'
                                          : '1px solid rgba(255,255,255,0.22)',
                                      background: `rgb(${Math.round(sample.rgb[0] * 255)}, ${Math.round(sample.rgb[1] * 255)}, ${Math.round(sample.rgb[2] * 255)})`,
                                      color: sample.lab[0] > 55 ? '#09090b' : '#ffffff',
                                      fontSize: 10,
                                      fontWeight: 700,
                                      cursor: 'pointer',
                                    }}
                                  >
                                    <span>{sample.mode === 'subtract' ? '−' : '+'}</span>
                                    <X size={9} />
                                  </button>
                                ))}
                              </div>
                            )}

                            <div className="dp-slider-row">
                              <div className="dp-slider-head">
                                <span className="dp-slider-label">Refine</span>
                                <span className="dp-slider-val mono">
                                  {Math.round(activeLocalMask.colorRange)}
                                </span>
                              </div>
                              <input
                                type="range"
                                data-testid="color-range-refine-slider"
                                min={1}
                                max={100}
                                value={activeLocalMask.colorRange}
                                onPointerDown={handleMaskSliderPointerDown}
                                onPointerUp={handleMaskSliderPointerUp}
                                onPointerCancel={handleMaskSliderPointerUp}
                                onDoubleClick={() =>
                                  onUpdateMask(activeLocalMask.id, { colorRange: 38 }, true)
                                }
                                onChange={(e) =>
                                  onUpdateMask(
                                    activeLocalMask.id,
                                    { colorRange: Number(e.target.value) },
                                    false,
                                  )
                                }
                                className="dp-range"
                                style={
                                  {
                                    '--dp-pct': `${((activeLocalMask.colorRange - 1) / 99) * 100}%`,
                                  } as React.CSSProperties
                                }
                              />
                            </div>

                            <label
                              style={{
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: 5,
                                fontSize: 10.5,
                                color: '#a1a1aa',
                                cursor: 'pointer',
                              }}
                            >
                              <input
                                type="checkbox"
                                checked={activeLocalMask.shadowInvariant !== false}
                                onChange={(e) =>
                                  onUpdateMask(
                                    activeLocalMask.id,
                                    { shadowInvariant: e.target.checked },
                                    true,
                                  )
                                }
                              />
                              <span>Shadow-Invariant Chroma (L*a*b*)</span>
                            </label>
                          </div>
                        )}

                        {/* Lightroom Luminance Range Controls */}
                        {activeLocalMask.kind === 'luminance' && (
                          <div
                            data-testid="luma-range-controls"
                            style={{
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 8,
                              paddingBottom: 8,
                              marginBottom: 4,
                              borderBottom: '1px solid rgba(255,255,255,0.08)',
                            }}
                          >
                            <button
                              type="button"
                              data-testid="luma-range-picker-btn"
                              className={`dp-pill-btn ${
                                activeTool === 'mask-color-picker' ? 'active' : ''
                              }`}
                              onClick={() => onSelectTool('mask-color-picker')}
                              title="Click on photo to pick target luminance range"
                            >
                              <Pipette size={11} /> Pick Luminance on Canvas
                            </button>

                            <div className="dp-slider-row">
                              <div className="dp-slider-head">
                                <span className="dp-slider-label">Range Min (Shadows)</span>
                                <span className="dp-slider-val mono">
                                  {Math.round(activeLocalMask.lumaMin)}
                                </span>
                              </div>
                              <input
                                type="range"
                                data-testid="luma-min-slider"
                                min={0}
                                max={100}
                                value={activeLocalMask.lumaMin}
                                onPointerDown={handleMaskSliderPointerDown}
                                onPointerUp={handleMaskSliderPointerUp}
                                onPointerCancel={handleMaskSliderPointerUp}
                                onDoubleClick={() =>
                                  onUpdateMask(activeLocalMask.id, { lumaMin: 40 }, true)
                                }
                                onChange={(e) =>
                                  onUpdateMask(
                                    activeLocalMask.id,
                                    { lumaMin: Number(e.target.value) },
                                    false,
                                  )
                                }
                                className="dp-range"
                                style={{ '--dp-pct': `${activeLocalMask.lumaMin}%` } as React.CSSProperties}
                              />
                            </div>

                            <div className="dp-slider-row">
                              <div className="dp-slider-head">
                                <span className="dp-slider-label">Range Max (Highlights)</span>
                                <span className="dp-slider-val mono">
                                  {Math.round(activeLocalMask.lumaMax)}
                                </span>
                              </div>
                              <input
                                type="range"
                                data-testid="luma-max-slider"
                                min={0}
                                max={100}
                                value={activeLocalMask.lumaMax}
                                onPointerDown={handleMaskSliderPointerDown}
                                onPointerUp={handleMaskSliderPointerUp}
                                onPointerCancel={handleMaskSliderPointerUp}
                                onDoubleClick={() =>
                                  onUpdateMask(activeLocalMask.id, { lumaMax: 100 }, true)
                                }
                                onChange={(e) =>
                                  onUpdateMask(
                                    activeLocalMask.id,
                                    { lumaMax: Number(e.target.value) },
                                    false,
                                  )
                                }
                                className="dp-range"
                                style={{ '--dp-pct': `${activeLocalMask.lumaMax}%` } as React.CSSProperties}
                              />
                            </div>
                          </div>
                        )}

                        {/* Edge Refine / Feather Slider (0–100) */}
                        <div className="dp-slider-row">
                          <div className="dp-slider-head">
                            <span className="dp-slider-label">
                              {activeLocalMask.kind === 'luminance'
                                ? 'Smoothness / Falloff'
                                : 'Edge Refine / Feather'}
                            </span>
                            <span className="dp-slider-val mono">
                              {Math.round(activeLocalMask.feather)}
                            </span>
                          </div>
                          <input
                            type="range"
                            data-testid="mask-edge-refine-slider"
                            min={0}
                            max={100}
                            value={activeLocalMask.feather}
                            onPointerDown={handleMaskSliderPointerDown}
                            onPointerUp={handleMaskSliderPointerUp}
                            onPointerCancel={handleMaskSliderPointerUp}
                            onDoubleClick={() =>
                              onUpdateMask(activeLocalMask.id, { feather: 50 }, true)
                            }
                            onChange={(e) =>
                              onUpdateMask(
                                activeLocalMask.id,
                                { feather: Number(e.target.value) },
                                false,
                              )
                            }
                            className="dp-range"
                            style={
                              {
                                '--dp-pct': `${activeLocalMask.feather}%`,
                              } as React.CSSProperties
                            }
                          />
                        </div>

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
                              onPointerDown={handleMaskSliderPointerDown}
                              onPointerUp={handleMaskSliderPointerUp}
                              onPointerCancel={handleMaskSliderPointerUp}
                              onDoubleClick={() => onChangeMaskBrushRadius(0.08)}
                              onChange={(e) => onChangeMaskBrushRadius(Number(e.target.value))}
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
                                data-testid={`mask-slider-${spec.key}`}
                                min={spec.min}
                                max={spec.max}
                                step={spec.step ?? 1}
                                value={val}
                                onPointerDown={handleMaskSliderPointerDown}
                                onPointerUp={handleMaskSliderPointerUp}
                                onPointerCancel={handleMaskSliderPointerUp}
                                onDoubleClick={() => {
                                  onBeginEdit();
                                  onUpdateMaskAdjustment(activeLocalMask.id, spec.key, 0);
                                }}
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
                </div>
              )}

              {/* Flyout: Manual Crop */}
              {leftFlyout === 'crop' && (
                <div className="dp-cards-stack">
                  <div className="dp-card" data-testid="left-crop-card">
                    <div className="dp-card-head">
                      <span className="dp-card-title">Aspect Ratio</span>
                    </div>
                    <div className="dp-card-body">
                      <div className="dp-pill-group full">
                        {(['free', '1:1', '4:5', '3:2', '16:9', '9:16'] as CropAspectPreset[]).map(
                          (aspect) => (
                            <button
                              key={aspect}
                              type="button"
                              className={`dp-pill-btn ${cropRect && cropAspect === aspect ? 'active' : ''}`}
                              disabled={!targetImageLayer}
                              onClick={() => {
                                if (!cropRect) onStartCrop();
                                onChangeCropAspect(aspect);
                              }}
                            >
                              {aspect === 'free' ? 'Free' : aspect}
                            </button>
                          ),
                        )}
                      </div>
                      {cropRect && (
                        <div className="dp-pill-group full">
                          <button
                            type="button"
                            className="dp-pill-btn"
                            onClick={() => {
                              onCancelCrop();
                              setLeftFlyout(null);
                            }}
                          >
                            <X size={12} /> Cancel
                          </button>
                          <button
                            type="button"
                            className="dp-pill-btn active"
                            onClick={() => {
                              onApplyCrop();
                              setLeftFlyout(null);
                            }}
                          >
                            <Check size={12} /> Apply Crop
                          </button>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Geometry & Upright */}
                  <div className="dp-card" data-testid="geometry-upright-card">
                    <div className="dp-card-head">
                      <span className="dp-card-title">Geometry &amp; Upright</span>
                      <button
                        type="button"
                        className="dp-pill-btn"
                        disabled={!targetImageLayer}
                        onClick={() => {
                          onBeginEdit();
                          onChangeAdjustment('perspectiveV', 0);
                          onChangeAdjustment('perspectiveH', 0);
                        }}
                        title="Reset Perspective"
                      >
                        Reset
                      </button>
                    </div>
                    <div className="dp-card-body">
                      {onAutoLevelHorizon && (
                        <div className="dp-pill-group full" style={{ marginBottom: 8 }}>
                          <button
                            type="button"
                            className="dp-pill-btn active"
                            disabled={!targetImageLayer}
                            onClick={onAutoLevelHorizon}
                            data-testid="auto-level-horizon-btn"
                          >
                            <Wand2 size={12} /> Auto-Level Horizon
                          </button>
                        </div>
                      )}
                      {GEOMETRY_SLIDERS.map(renderSlider)}
                    </div>
                  </div>

                  {/* Optics / Lens Corrections */}
                  <div className="dp-card" data-testid="optics-lens-card">
                    <div className="dp-card-head">
                      <span className="dp-card-title">Optics &amp; Lens</span>
                      <button
                        type="button"
                        className={`dp-pill-btn ${(adj.defringe ?? 0) > 0 ? 'active' : ''}`}
                        disabled={!targetImageLayer}
                        onClick={() => {
                          onBeginEdit();
                          onChangeAdjustment('defringe', (adj.defringe ?? 0) > 0 ? 0 : 60);
                        }}
                        data-testid="optics-defringe-toggle"
                        title="Toggle Chromatic Aberration Defringe"
                      >
                        Remove CA
                      </button>
                    </div>
                    <div className="dp-card-body">{OPTICS_SLIDERS.map(renderSlider)}</div>
                  </div>
                </div>
              )}

              {/* Flyout: Remove / Heal (Object Remove + Smooth Skin + Clone Stamp) */}
              {leftFlyout === 'heal' && (
                <div className="dp-cards-stack" data-testid="photo-heal-panel">
                  {/* 1. Object Remove */}
                  <div className="dp-card" data-testid="heal-object-remove-card">
                    <div className="dp-card-head">
                      <span className="dp-card-title">Object Remove</span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={activeTool === 'spot-heal'}
                        disabled={!targetImageLayer}
                        className={`dp-switch sm ${activeTool === 'spot-heal' ? 'on' : ''}`}
                        onClick={() =>
                          onSelectTool(activeTool === 'spot-heal' ? 'select' : 'spot-heal')
                        }
                        aria-label="Toggle Object Remove"
                      />
                    </div>
                    <div className="dp-card-body">
                      {onChangeObjectRemovalMode && (
                        <div className="dp-pill-group full" role="group" aria-label="Object Removal Mode">
                          <button
                            type="button"
                            className={`dp-pill-btn ${activeTool === 'spot-heal' && objectRemovalMode === 'brush' ? 'active' : ''}`}
                            onClick={() => {
                              onSelectTool('spot-heal');
                              onChangeObjectRemovalMode('brush');
                            }}
                          >
                            <Brush size={12} /> Brush
                          </button>
                          <button
                            type="button"
                            className={`dp-pill-btn ${activeTool === 'spot-heal' && objectRemovalMode === 'click' ? 'active' : ''}`}
                            onClick={() => {
                              onSelectTool('spot-heal');
                              onChangeObjectRemovalMode('click');
                            }}
                          >
                            <MousePointerClick size={12} /> Click
                          </button>
                        </div>
                      )}
                      {onChangeObjectRemovalOp && (
                        <div className="dp-pill-group full" role="group" aria-label="Object Removal Operation">
                          <button
                            type="button"
                            className={`dp-pill-btn ${objectRemovalOp === 'add' ? 'active' : ''}`}
                            onClick={() => {
                              if (activeTool !== 'spot-heal') onSelectTool('spot-heal');
                              onChangeObjectRemovalOp('add');
                            }}
                          >
                            <Plus size={12} /> Add
                          </button>
                          <button
                            type="button"
                            className={`dp-pill-btn ${objectRemovalOp === 'subtract' ? 'active' : ''}`}
                            onClick={() => {
                              if (activeTool !== 'spot-heal') onSelectTool('spot-heal');
                              onChangeObjectRemovalOp('subtract');
                            }}
                          >
                            <Minus size={12} /> Subtract
                          </button>
                        </div>
                      )}
                      {objectRemovalMode === 'brush' && (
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
                            onDoubleClick={() => onUpdateBrushSettings({ size: 28 })}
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
                      {hasSmartSelectMask && (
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
                      )}
                      {objectRemovalStatus && (
                        <div className="dp-ai-status-slot" role="status" aria-live="polite">
                          {objectRemovalStatus}
                        </div>
                      )}
                    </div>
                  </div>

                  {/* 2. Smooth Skin Retouch */}
                  <div className="dp-card" data-testid="heal-skin-smooth-card">
                    <div className="dp-card-head">
                      <span className="dp-card-title">Smooth Skin</span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={skinSmooth.enabled}
                        className={`dp-switch sm ${skinSmooth.enabled ? 'on' : ''}`}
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
                          onDoubleClick={() =>
                            onUpdateSkinSmooth({ enabled: true, amount: 0 }, true)
                          }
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
                          <span className="dp-slider-label">Texture</span>
                          <span className="dp-slider-val mono">{skinSmooth.texture}%</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={skinSmooth.texture}
                          disabled={!targetImageLayer}
                          onPointerDown={onBeginEdit}
                          onDoubleClick={() =>
                            onUpdateSkinSmooth({ enabled: true, texture: 50 }, true)
                          }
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

                  {/* 3. Clone Stamp */}
                  <div className="dp-card" data-testid="heal-clone-card">
                    <div className="dp-card-head">
                      <span className="dp-card-title">Clone Stamp</span>
                      <button
                        type="button"
                        role="switch"
                        aria-checked={activeTool === 'clone-stamp'}
                        disabled={!targetImageLayer}
                        className={`dp-switch sm ${activeTool === 'clone-stamp' ? 'on' : ''}`}
                        onClick={() =>
                          onSelectTool(activeTool === 'clone-stamp' ? 'select' : 'clone-stamp')
                        }
                        aria-label="Toggle Clone Stamp"
                      />
                    </div>
                    <div className="dp-card-body">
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
                          onDoubleClick={() => onUpdateBrushSettings({ size: 28 })}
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
                      <p className="dp-topaz-desc">
                        Alt+Click on the canvas to set a clone source point, then paint.
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* Flyout: Smooth Skin */}
              {leftFlyout === 'skin-smooth' && (
                <div className="dp-cards-stack">
                  <div className="dp-card" data-testid="photo-skin-smooth-card">
                    <div className="dp-card-head">
                      <span className="dp-card-title">Smooth Skin Retouch</span>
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
                          onDoubleClick={() =>
                            onUpdateSkinSmooth({ enabled: true, amount: 0 }, true)
                          }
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
                          <span className="dp-slider-label">Texture</span>
                          <span className="dp-slider-val mono">{skinSmooth.texture}%</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={100}
                          value={skinSmooth.texture}
                          disabled={!targetImageLayer}
                          onPointerDown={onBeginEdit}
                          onDoubleClick={() =>
                            onUpdateSkinSmooth({ enabled: true, texture: 50 }, true)
                          }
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
                </div>
              )}

              {/* Flyout: Clone Stamp */}
              {leftFlyout === 'clone' && (
                <div className="dp-cards-stack">
                  <div className="dp-card">
                    <div className="dp-card-head">
                      <span className="dp-card-title">Clone Stamp</span>
                    </div>
                    <div className="dp-card-body">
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
                          onDoubleClick={() => onUpdateBrushSettings({ size: 28 })}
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
                      <p className="dp-topaz-desc">
                        Alt+Click on the canvas to set a clone source point, then paint.
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </div>
          </aside>
        )}
          </div>
        )}

        {/* CENTER CANVAS + COLLAPSIBLE FILMSTRIP + BOTTOM BAR */}
        <main className="dp-center-column">
          {libraryViewMode === 'grid' && galleryElement ? (
            <div className="dp-gallery-host">{galleryElement}</div>
          ) : (
            <div className="dp-canvas-host">
              <div
                className={`dp-canvas-stage-wrap ${showSideBySideOverlay ? 'is-side-by-side' : ''}`}
              >
                {/* Side-by-Side Left Pane: Untouched Original (Before) */}
                {showSideBySideOverlay && (originalImageSrc || targetImageLayer?.src) && (
                  <div className="dp-side-original-card" data-testid="photo-side-original">
                    <span className="dp-split-badge left">Before</span>
                    <img
                      src={originalImageSrc || targetImageLayer?.src}
                      alt=""
                      crossOrigin={
                        /^https?:\/\//i.test(originalImageSrc || targetImageLayer?.src || '')
                          ? 'anonymous'
                          : undefined
                      }
                      className="dp-side-original-img"
                      draggable={false}
                    />
                  </div>
                )}

                {showSideBySideOverlay ? (
                  <div className="dp-side-after-wrap" data-testid="photo-side-after">
                    <span className="dp-split-badge right">After</span>
                    {children}
                  </div>
                ) : (
                  children
                )}

                {/* Split View Interactive Before/After Overlay */}
                {showSplitOverlay && viewportMetrics && (originalImageSrc || targetImageLayer?.src) && (
                  <div
                    className="dp-split-overlay"
                    data-testid="photo-split-overlay"
                    style={{
                      left: viewportMetrics.artboardX,
                      top: viewportMetrics.artboardY,
                      width: viewportMetrics.docWidth * viewportMetrics.zoom,
                      height: viewportMetrics.docHeight * viewportMetrics.zoom,
                    }}
                  >
                    <div
                      className="dp-split-before-pane"
                      style={{ width: `${splitPercent}%` }}
                    >
                      <img
                        src={originalImageSrc || targetImageLayer?.src}
                        alt=""
                        crossOrigin={
                          /^https?:\/\//i.test(originalImageSrc || targetImageLayer?.src || '')
                            ? 'anonymous'
                            : undefined
                        }
                        className="dp-split-before-img"
                        style={{
                          width: viewportMetrics.docWidth * viewportMetrics.zoom,
                          height: viewportMetrics.docHeight * viewportMetrics.zoom,
                        }}
                        draggable={false}
                      />
                      <span className="dp-split-badge left">Before</span>
                    </div>
                    <span className="dp-split-badge right">After</span>
                    <div
                      className="dp-split-divider"
                      style={{ left: `${splitPercent}%` }}
                      onPointerDown={handleSplitPointerDown}
                      onPointerMove={handleSplitPointerMove}
                      onPointerUp={handleSplitPointerUp}
                      role="slider"
                      aria-label="Before and After split slider"
                      aria-valuemin={2}
                      aria-valuemax={98}
                      aria-valuenow={Math.round(splitPercent)}
                      tabIndex={0}
                      data-testid="photo-split-divider"
                    >
                      <div className="dp-split-handle">
                        <ChevronLeft size={10} />
                        <ChevronRight size={10} />
                      </div>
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

                {/* Clear Indicator Pill when Rubylith / B&W Mask Overlay is ON */}
                {showMaskOverlay && activeLocalMask && !cropRect && !expandActive && (
                  <button
                    type="button"
                    className="dp-mask-overlay-pill"
                    data-testid="mask-overlay-indicator-pill"
                    onClick={() =>
                      onSetMaskOverlay ? onSetMaskOverlay(false) : onToggleMaskOverlay()
                    }
                    title="Click or press O to hide mask overlay"
                  >
                    <span className="dp-mask-overlay-dot" aria-hidden="true" />
                    <span>Mask Overlay ON · O to hide</span>
                  </button>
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
              </div>
            </div>
          )}

          {/* COLLAPSIBLE FILMSTRIP DRAWER (Toggled by Open Images in bottom bar — Thumbnails Only) */}
          {!isFullScreen && filmstripOpen && (
            <section
              className="dp-filmstrip-zone dp-filmstrip-section"
              data-testid="photo-bottom-filmstrip"
              aria-label="Project Filmstrip"
            >
              <div className="dp-filmstrip-bar">
                <div className="dp-film-left-controls">
                  <button
                    type="button"
                    className="dp-film-import-btn"
                    onClick={onImportFilmstripClick}
                    title="Import Photos to Filmstrip"
                  >
                    <Plus size={13} />
                    <span>Import</span>
                  </button>
                  <button
                    type="button"
                    className={`dp-film-selall-btn ${
                      selectedPhotoIds.size > 0 &&
                      selectedPhotoIds.size === visibleFilmstripEntries.length
                        ? 'active'
                        : ''
                    }`}
                    data-testid="filmstrip-select-all-btn"
                    onClick={() => {
                      if (
                        selectedPhotoIds.size > 0 &&
                        selectedPhotoIds.size === visibleFilmstripEntries.length
                      ) {
                        setSelectedPhotoIds(new Set());
                      } else {
                        setSelectedPhotoIds(new Set(visibleFilmstripEntries.map((e) => e.id)));
                      }
                    }}
                    title="Select All photos in current filter for batch Sync"
                  >
                    {selectedPhotoIds.size > 0 ? `Sel (${selectedPhotoIds.size})` : 'Sel All'}
                  </button>
                </div>

                <div
                  ref={filmstripTrackRef}
                  className="dp-filmstrip-track"
                  onWheel={handleFilmstripWheel}
                >
                  {visibleFilmstripEntries.length === 0 ? (
                    <div className="dp-film-empty-msg" data-testid="filmstrip-empty-msg">
                      No photos match this filter.
                    </div>
                  ) : (
                    visibleFilmstripEntries.map((entry, idx) => {
                      const isActive = entry.id === activePhotoId;
                      const isMultiSelected = selectedPhotoIds.has(entry.id);
                      const meta = photoMetaMap[entry.id];
                      const flag = meta?.flag ?? 'none';
                      const rating = meta?.rating ?? 0;
                      return (
                        <div
                          key={entry.id}
                          className={`dp-film-card ${isActive ? 'active' : ''} ${
                            isMultiSelected ? 'multi-selected' : ''
                          } ${flag === 'reject' ? 'is-rejected' : ''}`}
                          title={entry.title}
                          data-testid={`filmstrip-card-${idx}`}
                          style={{
                            contentVisibility: 'auto',
                            containIntrinsicSize: '72px 54px',
                          }}
                          onClick={(e) => {
                            if (e.shiftKey && lastClickedPhotoIdRef.current) {
                              e.preventDefault();
                              const anchorIdx = visibleFilmstripEntries.findIndex(
                                (it) => it.id === lastClickedPhotoIdRef.current,
                              );
                              if (anchorIdx >= 0) {
                                const lo = Math.min(anchorIdx, idx);
                                const hi = Math.max(anchorIdx, idx);
                                setSelectedPhotoIds((prev) => {
                                  const next = new Set(prev);
                                  for (let i = lo; i <= hi; i += 1) {
                                    next.add(visibleFilmstripEntries[i].id);
                                  }
                                  return next;
                                });
                                return;
                              }
                            }
                            if (e.metaKey || e.ctrlKey) {
                              e.preventDefault();
                              lastClickedPhotoIdRef.current = entry.id;
                              setSelectedPhotoIds((prev) => {
                                const next = new Set(prev);
                                if (next.has(entry.id)) next.delete(entry.id);
                                else next.add(entry.id);
                                return next;
                              });
                              return;
                            }
                            lastClickedPhotoIdRef.current = entry.id;
                            setSelectedPhotoIds(new Set([entry.id]));
                            if (entry.projectItem) onSelectProjectPhoto(entry.projectItem.id);
                            else if (entry.stockItem) onSelectStockPhoto(entry.stockItem);
                          }}
                        >
                          <div className="dp-film-thumb-wrap">
                            <LazyFilmstripThumb
                              thumbUrl={entry.thumbUrl}
                              sourceFile={entry.projectItem?.sourceFile}
                              alt={entry.title}
                            />
                            {flag === 'pick' && (
                              <span
                                className="dp-film-flag-badge pick"
                                title="Picked"
                                aria-label="Picked"
                              >
                                <Check size={8} strokeWidth={3} />
                              </span>
                            )}
                            {flag === 'reject' && (
                              <span
                                className="dp-film-flag-badge reject"
                                title="Rejected"
                                aria-label="Rejected"
                              >
                                <X size={8} strokeWidth={3} />
                              </span>
                            )}
                            {rating > 0 && (
                              <span
                                className="dp-film-star-badge mono"
                                title={`${rating} Stars`}
                              >
                                ★{rating}
                              </span>
                            )}
                            {entry.edited && <span className="dp-film-edited-dot" title="Edited" />}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            </section>
          )}

          {/* MINIMAL TOPAZ-STYLE BOTTOM BAR */}
          {!isFullScreen && (
            <footer className="dp-topaz-bottombar" data-testid="photo-bottom-bar">
              <div className="dp-topaz-bottom-left">
                <button
                  type="button"
                  className={`dp-bottom-open-btn ${filmstripOpen ? 'active' : ''}`}
                  onClick={() => setFilmstripOpen((v) => !v)}
                  data-testid="bottom-open-images-btn"
                >
                  {filmstripOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
                  <ImageIcon size={12} />
                  <span>Open Images</span>
                  <span className="dp-bottom-count mono">{visibleFilmstripEntries.length}</span>
                </button>

                {/* PREVIEW UPDATED / STATUS READOUT ON LEFT */}
                <div className="dp-bottom-status-pill" data-testid="topaz-status-row">
                  <div className="dp-topaz-status-left" role="status" aria-live="polite">
                    <span className="dp-topaz-status-dot" />
                    <span className="dp-topaz-status-text">
                      {partMaskStatus ||
                        upscaleStatus ||
                        objectRemovalStatus ||
                        lensBlurStatus ||
                        depthRelightStatus ||
                        faceRestoreStatus ||
                        aiDenoiseStatus ||
                        colorizeStatus ||
                        scratchRepairStatus ||
                        autoRestoreStatus ||
                        expandStatus ||
                        bgRemovalStatus ||
                        skyReplaceStatus ||
                        (autopilotBusy ? 'Scanning photo…' : 'Preview Updated')}
                    </span>
                  </div>
                  <div className="dp-topaz-status-actions">
                    <button
                      type="button"
                      className={`dp-icon-xs ${compareMode === 'split' ? 'active' : ''}`}
                      onClick={() =>
                        setCompareMode((m) => (m === 'split' ? 'single' : 'split'))
                      }
                      title="Toggle Split Before / After"
                      aria-label="Toggle Split View"
                      data-testid="topaz-split-toggle"
                    >
                      <SplitSquareHorizontal size={12} />
                    </button>
                    <button
                      type="button"
                      className="dp-icon-xs"
                      onClick={() => onSetZoomPreset('fit')}
                      title="Fit to Screen"
                      aria-label="Fit to Screen"
                    >
                      <Maximize2 size={12} />
                    </button>
                    {onRunAutopilot && (
                      <button
                        type="button"
                        className={`dp-icon-xs ${autopilotReport ? 'active' : ''}`}
                        disabled={autopilotBusy || !targetImageLayer}
                        onClick={() => {
                          setLeftFlyout('ai');
                          onRunAutopilot();
                        }}
                        title="Run Autopilot"
                        aria-label="Run Autopilot"
                      >
                        <Sparkles size={12} />
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="dp-topaz-bottom-right">
                <div className="dp-bottom-view-group" role="group" aria-label="View Mode">
                  <button
                    type="button"
                    className={`dp-bottom-icon-btn ${compareMode === 'single' ? 'active' : ''}`}
                    onClick={() => handleChangeCompareMode('single')}
                    title="Single View"
                    aria-label="Single View"
                    data-testid="view-mode-single"
                  >
                    <Square size={12} />
                  </button>
                  <button
                    type="button"
                    className={`dp-bottom-icon-btn ${compareMode === 'split' ? 'active' : ''}`}
                    onClick={() => handleChangeCompareMode('split')}
                    title="Split Before / After"
                    aria-label="Split Before and After"
                    data-testid="view-mode-split"
                  >
                    <SplitSquareHorizontal size={12} />
                  </button>
                  <button
                    type="button"
                    className={`dp-bottom-icon-btn ${compareMode === 'side-by-side' ? 'active' : ''}`}
                    onClick={() => handleChangeCompareMode('side-by-side')}
                    title="Side-by-Side Comparison"
                    aria-label="Side-by-Side"
                    data-testid="view-mode-side"
                  >
                    <Columns2 size={12} />
                  </button>
                </div>

                <div className="dp-bottom-zoom-pills">
                  <button
                    type="button"
                    className={`dp-bottom-zpill ${!navViewportRect.canPan ? 'active' : ''}`}
                    onClick={() => onSetZoomPreset('fit')}
                  >
                    Fit
                  </button>
                  <button
                    type="button"
                    className={`dp-bottom-zpill mono ${currentZoomPct === 100 ? 'active' : ''}`}
                    onClick={() => onSetZoomPreset(1)}
                  >
                    100%
                  </button>
                  <button
                    type="button"
                    className={`dp-bottom-zpill mono ${currentZoomPct === 200 ? 'active' : ''}`}
                    onClick={() => onSetZoomPreset(2)}
                  >
                    200%
                  </button>
                </div>
              </div>
            </footer>
          )}
        </main>

        {/* RIGHT: LIGHTROOM-STYLE EDIT SIDEBAR (Collapsible) */}
        {!isFullScreen && !rightCollapsed && (
          <aside
            className="dp-right-inspector dp-topaz-sidebar"
            data-testid="photo-right-inspector"
            aria-label="Lightroom Edit Inspector"
          >
            {/* 1. FULL-WIDTH LIVE RGB + LUMINANCE HISTOGRAM AT TOP OF RIGHT INSPECTOR */}
            <section
              className="dp-histogram-block dp-histogram-large"
              data-testid="photo-right-histogram"
              aria-label="RGB and Luminance Histogram"
            >
              <div className="dp-histogram-canvas-wrap">
                <LiveHistogram histogram={liveHistogram} theme="dark" height={120} />
              </div>

              {/* COMPACT AUTO-TONE & RESET ACTIONS */}
              <div className="dp-lr-quick-bar" data-testid="right-quick-actions">
                <button
                  type="button"
                  className="dp-lr-quick-btn"
                  onClick={onAutoFix}
                  disabled={!targetImageLayer}
                  data-testid="right-auto-tone-btn"
                  title="Auto-Tone Light & Color"
                >
                  <Wand2 size={11} />
                  <span>Auto-Tone</span>
                </button>
                <button
                  type="button"
                  className="dp-lr-quick-btn"
                  onClick={onResetAdjustments}
                  disabled={!targetImageLayer}
                  data-testid="right-reset-adj-btn"
                  title="Reset All Adjustments"
                >
                  <RotateCcw size={11} />
                  <span>Reset</span>
                </button>
              </div>
            </section>

            {/* 2. LIGHTROOM MAIN EDIT SECTIONS: Light, Tone Curve, Color (+ Color Mixer & Point Color), Color Grading, Effects, Creative Effects, Detail */}
            <div className="dp-inspector-scroll dp-topaz-scroll dp-lr-scroll">
              <div className="dp-lr-adjustments-stack" data-testid="photo-right-main-adjustments">
                {/* Light (Expanded by default) */}
                <section className="lr-accordion-section" data-testid="right-light-card">
                  {renderLrSectionHeader('light', 'Light')}
                  {colorSections.light && (
                    <div
                      className={`lr-accordion-body ${
                        mutedSections.light ? 'lr-section-muted' : ''
                      }`}
                    >
                      {LIGHT_SLIDERS.map(renderSlider)}
                    </div>
                  )}
                </section>

                {/* Tone Curve (Collapsible) */}
                <section className="lr-accordion-section" data-testid="right-tone-curve-card">
                  {renderLrSectionHeader('curves', 'Tone Curve')}
                  {colorSections.curves && (
                    <div
                      className={`lr-accordion-body ${
                        mutedSections.curves ? 'lr-section-muted' : ''
                      }`}
                    >
                      <ToneCurveEditor
                        curve={adj.toneCurve}
                        onBeginEdit={onBeginEdit}
                        onCommitEdit={onCommitEdit}
                        onChange={(next: ToneCurveData) => onChangeAdjustment('toneCurve', next)}
                      />
                    </div>
                  )}
                </section>

                {/* LIGHTROOM-STYLE COLOR SECTION (with nested Color Mixer & Point Color cards) */}
                <section className="lr-accordion-section" data-testid="right-color-card">
                  {renderLrSectionHeader('color', 'Color')}

                  {colorSections.color && (
                    <div
                      className={`lr-accordion-body lr-color-body ${
                        mutedSections.color ? 'lr-section-muted' : ''
                      }`}
                    >
                      {/* White Balance Row */}
                      <div className="lr-wb-row">
                        <span className="lr-wb-label">White Balance</span>
                        <div className="lr-wb-select-wrap">
                          <select
                            className="lr-inline-select"
                            aria-label="White Balance"
                            value={adj.whiteBalance ?? 'custom'}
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
                                  onCommitEdit?.();
                                });
                              } else {
                                onPatchAdjustments({
                                  whiteBalance: presetId,
                                  temperature: found.temp,
                                  tint: found.tint,
                                });
                                onCommitEdit?.();
                              }
                            }}
                          >
                            {WHITE_BALANCE_PRESETS.map((w) => (
                              <option key={w.id} value={w.id}>
                                {w.label}
                              </option>
                            ))}
                          </select>
                          <ChevronDown size={11} className="lr-inline-chevron" />
                        </div>
                        <button
                          type="button"
                          className={`lr-wb-eyedropper ${
                            activeTool === 'wb-eyedropper' ? 'active' : ''
                          }`}
                          onClick={() =>
                            onSelectTool(
                              activeTool === 'wb-eyedropper' ? 'select' : 'wb-eyedropper',
                            )
                          }
                          title="Sample neutral gray on photo"
                          aria-label="White Balance Eyedropper"
                        >
                          <Pipette size={14} />
                        </button>
                      </div>

                      {/* Temp, Tint, Vibrance, Saturation Lightroom Gradient Sliders */}
                      <div className="lr-inline-sliders">
                        {(
                          [
                            {
                              key: 'temperature' as const,
                              label: 'Temp',
                              val: adj.temperature,
                              trackClass: 'lr-grad-temp',
                              display: (5500 + Math.round(adj.temperature * 35)).toLocaleString(),
                            },
                            {
                              key: 'tint' as const,
                              label: 'Tint',
                              val: adj.tint,
                              trackClass: 'lr-grad-tint',
                              display:
                                adj.tint > 0
                                  ? `+ ${adj.tint}`
                                  : adj.tint < 0
                                    ? `− ${Math.abs(adj.tint)}`
                                    : '0',
                            },
                            {
                              key: 'vibrance' as const,
                              label: 'Vibrance',
                              val: adj.vibrance,
                              trackClass: 'lr-grad-vibrance',
                              display:
                                adj.vibrance > 0
                                  ? `+ ${adj.vibrance}`
                                  : adj.vibrance < 0
                                    ? `− ${Math.abs(adj.vibrance)}`
                                    : '0',
                            },
                            {
                              key: 'saturation' as const,
                              label: 'Saturation',
                              val: adj.saturation,
                              trackClass: 'lr-grad-saturation',
                              display:
                                adj.saturation > 0
                                  ? `+ ${adj.saturation}`
                                  : adj.saturation < 0
                                    ? `− ${Math.abs(adj.saturation)}`
                                    : '0',
                            },
                          ] as const
                        ).map((sl) => (
                          <div key={sl.key} className="lr-slider-line">
                            <span className="lr-slider-name">{sl.label}</span>
                            <div className="lr-slider-track-wrap">
                              <input
                                type="range"
                                min={-100}
                                max={100}
                                value={sl.val}
                                disabled={mutedSections.color}
                                onPointerDown={onBeginEdit}
                                onPointerUp={() => onCommitEdit?.()}
                                onDoubleClick={() => {
                                  onBeginEdit();
                                  onChangeAdjustment(sl.key, 0);
                                  onCommitEdit?.();
                                }}
                                onChange={(e) => {
                                  setMutedSections((prev) => ({ ...prev, color: false }));
                                  onChangeAdjustment(sl.key, Number(e.target.value));
                                }}
                                className={`lr-color-range ${sl.trackClass}`}
                                aria-label={sl.label}
                              />
                            </div>
                            <span className="lr-slider-readout mono">{sl.display}</span>
                          </div>
                        ))}
                      </div>

                      {/* NESTED CARD 1: COLOR MIXER */}
                      <div className="lr-nested-card" data-testid="right-color-mixer-card">
                        <div className="lr-nested-head">
                          <button
                            type="button"
                            className="lr-nested-title-btn"
                            onClick={() =>
                              setColorSections((s) => ({ ...s, mixer: !s.mixer }))
                            }
                            aria-expanded={colorSections.mixer}
                          >
                            <span className="lr-nested-icon-badge" aria-hidden="true">
                              <Palette size={13} />
                            </span>
                            <span className="lr-nested-title">Color Mixer</span>
                          </button>
                          <div className="lr-nested-head-right">
                            <button
                              type="button"
                              className={`lr-eye-btn ${mixerMuted ? 'muted' : ''}`}
                              title={
                                mixerMuted
                                  ? 'Show Color Mixer adjustments'
                                  : 'Hide Color Mixer adjustments'
                              }
                              aria-label={
                                mixerMuted
                                  ? 'Show Color Mixer adjustments'
                                  : 'Hide Color Mixer adjustments'
                              }
                              onClick={() => {
                                onBeginEdit();
                                if (!mixerMuted) {
                                  mixerBackupRef.current = adj.hsl
                                    ? JSON.parse(JSON.stringify(adj.hsl))
                                    : null;
                                  onChangeAdjustment('hsl', createDefaultHslMixer());
                                  setMixerMuted(true);
                                } else {
                                  if (mixerBackupRef.current) {
                                    onChangeAdjustment('hsl', mixerBackupRef.current);
                                  }
                                  setMixerMuted(false);
                                }
                                onCommitEdit?.();
                              }}
                            >
                              {mixerMuted ? <EyeOff size={13} /> : <Eye size={13} />}
                            </button>
                            <button
                              type="button"
                              className="lr-nested-chevron-btn"
                              onClick={() =>
                                setColorSections((s) => ({ ...s, mixer: !s.mixer }))
                              }
                              aria-label="Toggle Color Mixer"
                            >
                              {colorSections.mixer ? (
                                <ChevronDown size={12} />
                              ) : (
                                <ChevronRight size={12} />
                              )}
                            </button>
                          </div>
                        </div>

                        {colorSections.mixer &&
                          (() => {
                            const hslMap = { ...createDefaultHslMixer(), ...(adj.hsl ?? {}) };
                            const activeChMeta =
                              HSL_CHANNELS.find((c) => c.id === activeHslChannel) ??
                              HSL_CHANNELS[0];
                            const propsToShow: ('h' | 's' | 'l')[] =
                              mixerMode === 'color'
                                ? ['h', 's', 'l']
                                : mixerMode === 'hue'
                                  ? ['h']
                                  : mixerMode === 'saturation'
                                    ? ['s']
                                    : ['l'];

                            return (
                              <div className="lr-nested-body">
                                <div className="lr-mixer-subhead">
                                  <span className="lr-wb-label">Adjust</span>
                                  <div className="lr-wb-select-wrap">
                                    <select
                                      className="lr-inline-select"
                                      aria-label="Color Mixer Adjust Mode"
                                      value={mixerMode}
                                      onChange={(e) =>
                                        setMixerMode(
                                          e.target.value as
                                            | 'color'
                                            | 'hue'
                                            | 'saturation'
                                            | 'luminance',
                                        )
                                      }
                                    >
                                      <option value="color">Color</option>
                                      <option value="hue">Hue</option>
                                      <option value="saturation">Saturation</option>
                                      <option value="luminance">Luminance</option>
                                    </select>
                                    <ChevronDown size={11} className="lr-inline-chevron" />
                                  </div>
                                  <button
                                    type="button"
                                    className="lr-target-btn"
                                    title="Reset active color channel"
                                    aria-label="Targeted Color Mixer"
                                    onClick={() => {
                                      onBeginEdit();
                                      onChangeAdjustment('hsl', {
                                        ...hslMap,
                                        [activeHslChannel]: { h: 0, s: 0, l: 0 },
                                      });
                                      onCommitEdit?.();
                                    }}
                                  >
                                    <Crosshair size={14} />
                                  </button>
                                </div>

                                {/* 8 Hollow Colored Channel Circles with Active Fill + Modified Indicator Dot */}
                                <div
                                  className="lr-mixer-swatches"
                                  role="radiogroup"
                                  aria-label="Color Mixer Channels"
                                >
                                  {HSL_CHANNELS.map((ch) => {
                                    const chVal = hslMap[ch.id] ?? { h: 0, s: 0, l: 0 };
                                    const isModified =
                                      chVal.h !== 0 || chVal.s !== 0 || chVal.l !== 0;
                                    const isActive = activeHslChannel === ch.id;
                                    return (
                                      <button
                                        key={ch.id}
                                        type="button"
                                        role="radio"
                                        aria-checked={isActive}
                                        className={`lr-mixer-swatch-btn ${
                                          isActive ? 'active' : ''
                                        } ${isModified ? 'modified' : ''}`}
                                        style={
                                          {
                                            '--swatch-color': ch.swatch,
                                          } as React.CSSProperties
                                        }
                                        onClick={() => setActiveHslChannel(ch.id)}
                                        title={ch.label}
                                        aria-label={ch.label}
                                      >
                                        <span className="lr-mixer-ring">
                                          {isActive && <span className="lr-mixer-inner-dot" />}
                                        </span>
                                        <span
                                          className={`lr-mixer-mod-dot ${
                                            isModified ? 'visible' : ''
                                          }`}
                                          aria-hidden="true"
                                        />
                                      </button>
                                    );
                                  })}
                                </div>

                                {/* Hue / Saturation / Luminance Sliders */}
                                <div className="lr-inline-sliders">
                                  {propsToShow.map((prop) => {
                                    const val = hslMap[activeHslChannel]?.[prop] ?? 0;
                                    const label =
                                      prop === 'h'
                                        ? 'Hue'
                                        : prop === 's'
                                          ? 'Saturation'
                                          : 'Luminance';
                                    const display =
                                      val > 0
                                        ? `+ ${val}`
                                        : val < 0
                                          ? `− ${Math.abs(val)}`
                                          : '0';
                                    const h = activeChMeta.centerHue;
                                    const trackBg =
                                      prop === 'h'
                                        ? `linear-gradient(90deg, hsl(${(h + 330) % 360}, 70%, 46%), hsl(${h}, 72%, 48%), hsl(${(h + 35) % 360}, 70%, 46%))`
                                        : prop === 's'
                                          ? `linear-gradient(90deg, #4b5563, hsl(${h}, 78%, 48%))`
                                          : `linear-gradient(90deg, #18181b, hsl(${h}, 55%, 45%), #f1f5f9)`;
                                    const fillLeft = val >= 0 ? 50 : 50 + val / 2;
                                    const fillWidth = Math.abs(val) / 2;

                                    return (
                                      <div key={prop} className="lr-slider-line">
                                        <span className="lr-slider-name">{label}</span>
                                        <div className="lr-slider-track-wrap">
                                          <div
                                            className="lr-slider-track-bg"
                                            style={{ background: trackBg }}
                                          >
                                            {val !== 0 && (
                                              <div
                                                className="lr-slider-track-active"
                                                style={{
                                                  left: `${fillLeft}%`,
                                                  width: `${fillWidth}%`,
                                                }}
                                              />
                                            )}
                                          </div>
                                          <input
                                            type="range"
                                            min={-100}
                                            max={100}
                                            value={val}
                                            disabled={mixerMuted}
                                            onPointerDown={onBeginEdit}
                                            onPointerUp={() => onCommitEdit?.()}
                                            onDoubleClick={() => {
                                              onBeginEdit();
                                              const nextMap = {
                                                ...hslMap,
                                                [activeHslChannel]: {
                                                  ...hslMap[activeHslChannel],
                                                  [prop]: 0,
                                                },
                                              };
                                              onChangeAdjustment('hsl', nextMap);
                                              onCommitEdit?.();
                                            }}
                                            onChange={(e) => {
                                              setMixerMuted(false);
                                              const nextMap = {
                                                ...hslMap,
                                                [activeHslChannel]: {
                                                  ...hslMap[activeHslChannel],
                                                  [prop]: Number(e.target.value),
                                                },
                                              };
                                              onChangeAdjustment('hsl', nextMap);
                                            }}
                                            className="lr-color-range lr-transparent-track"
                                            aria-label={`${activeChMeta.label} ${label}`}
                                          />
                                        </div>
                                        <span className="lr-slider-readout mono">{display}</span>
                                      </div>
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })()}
                      </div>

                      {/* NESTED CARD 2: POINT COLOR */}
                      <div className="lr-nested-card" data-testid="right-point-color-card">
                        <div className="lr-nested-head">
                          <button
                            type="button"
                            className="lr-nested-title-btn"
                            data-testid="right-point-color-toggle"
                            onClick={() =>
                              setColorSections((s) => ({ ...s, pointColor: !s.pointColor }))
                            }
                            aria-expanded={colorSections.pointColor}
                          >
                            <span className="lr-nested-icon-badge" aria-hidden="true">
                              <svg width="13" height="13" viewBox="0 0 16 16" fill="none">
                                <rect
                                  x="2"
                                  y="2"
                                  width="12"
                                  height="12"
                                  rx="2.2"
                                  stroke="currentColor"
                                  strokeWidth="1.5"
                                />
                                <circle cx="6.2" cy="6.2" r="1.7" fill="currentColor" />
                              </svg>
                            </span>
                            <span className="lr-nested-title">Point Color</span>
                          </button>
                          <div className="lr-nested-head-right">
                            {(adj.pointColor?.enabled ?? false) && (
                              <button
                                type="button"
                                className="lr-eye-btn"
                                title="Reset Point Color"
                                aria-label="Reset Point Color"
                                onClick={() => {
                                  onBeginEdit();
                                  onChangeAdjustment('pointColor', { ...DEFAULT_POINT_COLOR });
                                  onCommitEdit?.();
                                }}
                              >
                                <RotateCcw size={11} />
                              </button>
                            )}
                            <button
                              type="button"
                              className="lr-nested-chevron-btn"
                              onClick={() =>
                                setColorSections((s) => ({ ...s, pointColor: !s.pointColor }))
                              }
                              aria-label="Toggle Point Color"
                            >
                              {colorSections.pointColor ? (
                                <ChevronDown size={12} />
                              ) : (
                                <ChevronRight size={12} />
                              )}
                            </button>
                          </div>
                        </div>

                        {colorSections.pointColor &&
                          (() => {
                            const pc = adj.pointColor ?? DEFAULT_POINT_COLOR;
                            const isEnabled = pc.enabled;
                            const [tr, tg, tb] = pc.targetRgb;
                            const beforeHex = `rgb(${Math.round(tr * 255)}, ${Math.round(
                              tg * 255,
                            )}, ${Math.round(tb * 255)})`;

                            const maxC = Math.max(tr, tg, tb);
                            const minC = Math.min(tr, tg, tb);
                            const l0 = (maxC + minC) * 0.5;
                            const d0 = maxC - minC;
                            const s0 =
                              d0 < 1e-4
                                ? 0
                                : l0 > 0.5
                                  ? d0 / (2 - maxC - minC)
                                  : d0 / (maxC + minC);
                            let h0 = 0;
                            if (d0 >= 1e-4) {
                              if (maxC === tr) h0 = ((tg - tb) / d0 + (tg < tb ? 6 : 0)) * 60;
                              else if (maxC === tg) h0 = ((tb - tr) / d0 + 2) * 60;
                              else h0 = ((tr - tg) / d0 + 4) * 60;
                            }
                            const nextH = (((h0 + pc.hueShift) % 360) + 360) % 360;
                            const nextS = Math.max(
                              0,
                              Math.min(
                                1,
                                s0 * (1 + pc.saturationShift / 100) +
                                  (pc.saturationShift > 0
                                    ? (pc.saturationShift / 100) * 0.12
                                    : 0),
                              ),
                            );
                            const nextL = Math.max(
                              0,
                              Math.min(1, l0 + (pc.luminanceShift / 100) * 0.38),
                            );
                            const afterHsl = `hsl(${Math.round(nextH)}, ${Math.round(
                              nextS * 100,
                            )}%, ${Math.round(nextL * 100)}%)`;

                            const updatePc = (patch: Partial<typeof pc>) => {
                              onChangeAdjustment('pointColor', {
                                ...pc,
                                enabled: true,
                                ...patch,
                              });
                            };

                            const puckX = Math.max(
                              4,
                              Math.min(96, ((pc.hueShift + 180) / 360) * 100),
                            );
                            const puckY = Math.max(
                              4,
                              Math.min(96, (1 - (pc.saturationShift + 100) / 200) * 100),
                            );
                            const lumY = Math.max(
                              4,
                              Math.min(96, (1 - (pc.luminanceShift + 100) / 200) * 100),
                            );

                            return (
                              <div className="lr-nested-body">
                                {/* Select a color in the photo row */}
                                <button
                                  type="button"
                                  className={`lr-pc-pick-row ${
                                    activeTool === 'point-color-eyedropper' ? 'active' : ''
                                  }`}
                                  onClick={() =>
                                    onSelectTool(
                                      activeTool === 'point-color-eyedropper'
                                        ? 'select'
                                        : 'point-color-eyedropper',
                                    )
                                  }
                                  title="Click any pixel on the photo to sample its color"
                                >
                                  <Pipette size={13} />
                                  <span className="lr-pc-pick-label">
                                    {activeTool === 'point-color-eyedropper'
                                      ? 'Click a color in the photo…'
                                      : 'Select a color in the photo'}
                                  </span>
                                  {isEnabled && (
                                    <span
                                      className="lr-pc-mini-swatches"
                                      title="Sampled → Shifted"
                                    >
                                      <i style={{ background: beforeHex }} />
                                      <i style={{ background: afterHsl }} />
                                    </span>
                                  )}
                                  <ChevronDown size={11} className="lr-pc-pick-chev" />
                                </button>

                                {/* 2D Color Picker Box + Vertical Luminance Bar */}
                                <div className="lr-pc-picker-grid">
                                  <div
                                    className={`lr-pc-2d-box ${isEnabled ? 'enabled' : 'disabled'}`}
                                    style={
                                      isEnabled
                                        ? {
                                            background: `linear-gradient(to top, #3f3f46, transparent), linear-gradient(90deg, hsl(${(h0 + 180) % 360}, 75%, 52%), hsl(${(h0 + 270) % 360}, 75%, 52%), hsl(${h0}, 80%, 52%), hsl(${(h0 + 90) % 360}, 75%, 52%), hsl(${(h0 + 180) % 360}, 75%, 52%))`,
                                          }
                                        : undefined
                                    }
                                    onPointerDown={(e) => {
                                      if (!isEnabled) {
                                        onSelectTool('point-color-eyedropper');
                                        return;
                                      }
                                      if (e.button !== 0) return;
                                      e.preventDefault();
                                      const box = e.currentTarget;
                                      onBeginEdit();
                                      const applyFromClient = (cx: number, cy: number) => {
                                        const rect = box.getBoundingClientRect();
                                        const nx = Math.max(
                                          0,
                                          Math.min(1, (cx - rect.left) / Math.max(1, rect.width)),
                                        );
                                        const ny = Math.max(
                                          0,
                                          Math.min(1, (cy - rect.top) / Math.max(1, rect.height)),
                                        );
                                        updatePc({
                                          hueShift: Math.round(nx * 360 - 180),
                                          saturationShift: Math.round((1 - ny) * 200 - 100),
                                        });
                                      };
                                      applyFromClient(e.clientX, e.clientY);
                                      const onMove = (ev: PointerEvent) => {
                                        if (ev.pointerType !== 'touch' && ev.buttons === 0) {
                                          cleanup();
                                          return;
                                        }
                                        applyFromClient(ev.clientX, ev.clientY);
                                      };
                                      const cleanup = () => {
                                        window.removeEventListener('pointermove', onMove, true);
                                        window.removeEventListener('pointerup', cleanup, true);
                                        window.removeEventListener('pointercancel', cleanup, true);
                                        window.removeEventListener('blur', cleanup);
                                        onCommitEdit?.();
                                      };
                                      window.addEventListener('pointermove', onMove, true);
                                      window.addEventListener('pointerup', cleanup, true);
                                      window.addEventListener('pointercancel', cleanup, true);
                                      window.addEventListener('blur', cleanup);
                                    }}
                                    title={
                                      isEnabled
                                        ? 'Drag horizontally for Hue Shift, vertically for Saturation Shift'
                                        : 'Select a color in the photo first'
                                    }
                                  >
                                    {isEnabled && (
                                      <span
                                        className="lr-pc-2d-puck"
                                        style={{
                                          left: `${puckX}%`,
                                          top: `${puckY}%`,
                                          background: afterHsl,
                                        }}
                                      />
                                    )}
                                  </div>

                                  <div
                                    className={`lr-pc-lum-bar ${isEnabled ? 'enabled' : 'disabled'}`}
                                    style={
                                      isEnabled
                                        ? {
                                            background: `linear-gradient(to bottom, #f8fafc, ${afterHsl} 50%, #09090b)`,
                                          }
                                        : undefined
                                    }
                                    onPointerDown={(e) => {
                                      if (!isEnabled) {
                                        onSelectTool('point-color-eyedropper');
                                        return;
                                      }
                                      if (e.button !== 0) return;
                                      e.preventDefault();
                                      const bar = e.currentTarget;
                                      onBeginEdit();
                                      const applyFromClient = (cy: number) => {
                                        const rect = bar.getBoundingClientRect();
                                        const ny = Math.max(
                                          0,
                                          Math.min(1, (cy - rect.top) / Math.max(1, rect.height)),
                                        );
                                        updatePc({
                                          luminanceShift: Math.round((1 - ny) * 200 - 100),
                                        });
                                      };
                                      applyFromClient(e.clientY);
                                      const onMove = (ev: PointerEvent) => {
                                        if (ev.pointerType !== 'touch' && ev.buttons === 0) {
                                          cleanup();
                                          return;
                                        }
                                        applyFromClient(ev.clientY);
                                      };
                                      const cleanup = () => {
                                        window.removeEventListener('pointermove', onMove, true);
                                        window.removeEventListener('pointerup', cleanup, true);
                                        window.removeEventListener('pointercancel', cleanup, true);
                                        window.removeEventListener('blur', cleanup);
                                        onCommitEdit?.();
                                      };
                                      window.addEventListener('pointermove', onMove, true);
                                      window.addEventListener('pointerup', cleanup, true);
                                      window.addEventListener('pointercancel', cleanup, true);
                                      window.addEventListener('blur', cleanup);
                                    }}
                                    title={
                                      isEnabled
                                        ? 'Drag vertically for Luminance Shift'
                                        : 'Select a color in the photo first'
                                    }
                                  >
                                    {isEnabled && (
                                      <span
                                        className="lr-pc-lum-thumb"
                                        style={{ top: `${lumY}%` }}
                                      />
                                    )}
                                  </div>
                                </div>

                                {/* Hue Shift, Saturation Shift, Luminance Shift (+ Range when enabled) */}
                                <div
                                  className={`lr-inline-sliders ${
                                    !isEnabled ? 'lr-sliders-dimmed' : ''
                                  }`}
                                >
                                  {(
                                    [
                                      {
                                        key: 'hueShift' as const,
                                        label: 'Hue Shift',
                                        min: -180,
                                        max: 180,
                                        val: pc.hueShift,
                                        fmt:
                                          pc.hueShift > 0
                                            ? `+ ${pc.hueShift}`
                                            : pc.hueShift < 0
                                              ? `− ${Math.abs(pc.hueShift)}`
                                              : '0',
                                      },
                                      {
                                        key: 'saturationShift' as const,
                                        label: 'Saturation Shift',
                                        min: -100,
                                        max: 100,
                                        val: pc.saturationShift,
                                        fmt:
                                          pc.saturationShift > 0
                                            ? `+ ${pc.saturationShift}`
                                            : pc.saturationShift < 0
                                              ? `− ${Math.abs(pc.saturationShift)}`
                                              : '0',
                                      },
                                      {
                                        key: 'luminanceShift' as const,
                                        label: 'Luminance Shift',
                                        min: -100,
                                        max: 100,
                                        val: pc.luminanceShift,
                                        fmt:
                                          pc.luminanceShift > 0
                                            ? `+ ${pc.luminanceShift}`
                                            : pc.luminanceShift < 0
                                              ? `− ${Math.abs(pc.luminanceShift)}`
                                              : '0',
                                      },
                                      ...(isEnabled
                                        ? [
                                            {
                                              key: 'range' as const,
                                              label: 'Range',
                                              min: 10,
                                              max: 100,
                                              val: pc.range,
                                              fmt: `${pc.range}`,
                                            },
                                          ]
                                        : []),
                                    ] as const
                                  ).map((sl) => (
                                    <div key={sl.key} className="lr-slider-line">
                                      <span className="lr-slider-name">{sl.label}</span>
                                      <div className="lr-slider-track-wrap">
                                        <input
                                          type="range"
                                          min={sl.min}
                                          max={sl.max}
                                          value={sl.val}
                                          disabled={!isEnabled}
                                          onPointerDown={onBeginEdit}
                                          onPointerUp={() => onCommitEdit?.()}
                                          onDoubleClick={() => {
                                            if (!isEnabled) return;
                                            onBeginEdit();
                                            updatePc({
                                              [sl.key]: sl.key === 'range' ? 50 : 0,
                                            });
                                            onCommitEdit?.();
                                          }}
                                          onChange={(e) =>
                                            updatePc({ [sl.key]: Number(e.target.value) })
                                          }
                                          className="lr-color-range lr-grad-neutral"
                                          aria-label={sl.label}
                                        />
                                      </div>
                                      <span className="lr-slider-readout mono">{sl.fmt}</span>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            );
                          })()}
                      </div>
                    </div>
                  )}
                </section>

                {/* Color Grading (3-Way Wheels, Collapsible) */}
                <section className="lr-accordion-section" data-testid="right-hsl-grading-card">
                  {renderLrSectionHeader('grading', 'Color Grading')}
                  {colorSections.grading && (
                    <div
                      className={`lr-accordion-body ${
                        mutedSections.grading ? 'lr-section-muted' : ''
                      }`}
                    >
                      <ColorGradingWheels
                        value={adj.colorGrading}
                        onBeginEdit={onBeginEdit}
                        onCommitEdit={onCommitEdit}
                        onChange={(next) => onChangeAdjustment('colorGrading', next)}
                      />
                    </div>
                  )}
                </section>

                {/* Effects (Moved to Right Inspector) */}
                <section className="lr-accordion-section" data-testid="right-effects-card">
                  {renderLrSectionHeader('effects', 'Effects')}
                  {colorSections.effects && (
                    <div
                      className={`lr-accordion-body ${
                        mutedSections.effects ? 'lr-section-muted' : ''
                      }`}
                    >
                      {EFFECTS_SLIDERS.map(renderSlider)}
                    </div>
                  )}
                </section>

                {/* Create Effect / Creative Effects (Moved to Right Inspector) */}
                <section className="lr-accordion-section" data-testid="right-creative-effects-card">
                  {renderLrSectionHeader('creative', 'Creative Effects')}
                  {colorSections.creative && (
                    <div
                      className={`lr-accordion-body ${
                        mutedSections.creative ? 'lr-section-muted' : ''
                      }`}
                    >
                      {CREATIVE_SLIDERS.map(renderSlider)}
                    </div>
                  )}
                </section>

                {/* Detail (Moved to Right Inspector) */}
                <section className="lr-accordion-section" data-testid="right-detail-card">
                  {renderLrSectionHeader('detail', 'Detail')}
                  {colorSections.detail && (
                    <div
                      className={`lr-accordion-body ${
                        mutedSections.detail ? 'lr-section-muted' : ''
                      }`}
                    >
                      {DETAIL_SLIDERS.map(renderSlider)}
                    </div>
                  )}
                </section>
              </div>
            </div>

            {/* 4. PINNED BOTTOM FULL-WIDTH SAVE IMAGE CTA */}
            <div className="dp-topaz-footer">
              <button
                id="photo-export-btn"
                type="button"
                className="dp-topaz-save-btn"
                data-testid="topaz-save-btn"
                onClick={() =>
                  onExportImage({
                    mime: exportMime,
                    quality: exportQuality,
                    scale: exportScale,
                  })
                }
              >
                Save Image
              </button>
            </div>
          </aside>
        )}
      </div>
    </div>
  );
}
