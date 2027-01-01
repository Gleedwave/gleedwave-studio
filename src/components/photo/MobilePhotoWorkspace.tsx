import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import {
  AlignJustify,
  Aperture,
  ArrowLeft,
  Brush,
  Check,
  Circle,
  CircleDashed,
  ClipboardPaste,
  CloudSun,
  Copy,
  Crop,
  Droplets,
  Eraser,
  Eye,
  EyeOff,
  FlipHorizontal2,
  FlipVertical2,
  Focus,
  Image as ImageIcon,
  Info,
  Layers,
  Moon,
  MoreHorizontal,
  MousePointerClick,
  Palette,
  RotateCcw,
  RotateCw,
  Scissors,
  Share,
  SlidersHorizontal,
  Sparkles,
  SplitSquareHorizontal,
  Stamp,
  Sun,
  Trash2,
  Undo2,
  Redo2,
  Upload,
  User,
  Wand2,
  X,
} from 'lucide-react';
import { scalePhotoAdjustments, type SharedColorPreset } from '../../lib/colorPresets';
import {
  BACKDROP_GRADIENT_PRESETS,
  BACKDROP_SCENIC_PRESETS,
  BACKDROP_SOLID_PRESETS,
} from '../../features/photo/photoBackdropsAndSkies';
import { SKY_PRESETS, type SkyPreset } from '../../utils/photoAiSegmentation';
import { PHOTO_STARTER_LIBRARY, type PhotoLibraryItem } from '../../photo/photoLibrary';
import type {
  CanvasExpandPadding,
  CanvasExpandPreset,
} from '../../features/photo/canvasExpand';
import type { AutopilotReport } from '../../features/photo/photoAutopilot';
import {
  DEFAULT_ADJUSTMENTS,
  DEFAULT_SKIN_SMOOTH,
  hasActiveLocalMasks,
  isNeutralAdjustments,
  type CanvasTheme,
  type ColorAdjustments,
  type CopiedPhotoEdits,
  type CropAspectPreset,
  type CropRect,
  type FilmstripPhotoItem,
  type ImageLayer,
  type LayerMaskData,
  type LocalMaskAdjustments,
  type LocalMaskKind,
  DEFAULT_LENS_BLUR,
  type LensBlurState,
  DEFAULT_DEPTH_RELIGHT,
  RELIGHT_COLOR_PRESETS,
  type DepthRelightState,
  DEFAULT_FACE_RESTORE,
  type FaceRestoreState,
  DEFAULT_AI_DENOISE,
  type AiDenoiseState,
  DEFAULT_COLORIZE,
  type ColorizeState,
  DEFAULT_SCRATCH_REPAIR,
  type ScratchRepairState,
  DEFAULT_AUTO_RESTORE,
  type AutoRestoreState,
  type ObjectRemovalMode,
  type PhotoLayer,
  type PhotoLocalMask,
  type RetouchBrushSettings,
  type RetouchTool,
  type SkinSmoothConfig,
  type SkyLayerConfig,
  type ToneCurveData,
} from './types';
import { getColorGradingProcessor, loadHtmlImage } from './renderPipeline';
import { ToneCurveEditor } from './ToneCurveEditor';
import { MobilePhotoSlider } from './MobilePhotoSlider';

export type MobilePhotoCategory =
  | 'ai'
  | 'presets'
  | 'crop'
  | 'light'
  | 'color'
  | 'effects'
  | 'detail'
  | 'optics'
  | 'retouch'
  | 'mask';

interface SliderDef {
  key: keyof ColorAdjustments;
  label: string;
  min: number;
  max: number;
  step?: number;
  defaultVal?: number;
  trackVariant?: 'default' | 'temp' | 'tint' | 'vibrance' | 'saturation' | 'hue';
  formatValue?: (val: number) => string;
}

const LIGHT_PARAMS: SliderDef[] = [
  {
    key: 'exposure',
    label: 'Exposure',
    min: -100,
    max: 100,
    step: 1,
    formatValue: (v) => {
      const ev = v / 20;
      return `${ev > 0 ? '+' : ''}${ev.toFixed(2)}`;
    },
  },
  { key: 'contrast', label: 'Contrast', min: -100, max: 100 },
  { key: 'highlights', label: 'Highlights', min: -100, max: 100 },
  { key: 'shadows', label: 'Shadows', min: -100, max: 100 },
  { key: 'whites', label: 'Whites', min: -100, max: 100 },
  { key: 'blacks', label: 'Blacks', min: -100, max: 100 },
];

const COLOR_PARAMS: SliderDef[] = [
  { key: 'temperature', label: 'Temp', min: -100, max: 100, trackVariant: 'temp' },
  { key: 'tint', label: 'Tint', min: -100, max: 100, trackVariant: 'tint' },
  { key: 'vibrance', label: 'Vibrance', min: -100, max: 100, trackVariant: 'vibrance' },
  { key: 'saturation', label: 'Saturation', min: -100, max: 100, trackVariant: 'saturation' },
];

const EFFECTS_PARAMS: SliderDef[] = [
  { key: 'texture', label: 'Texture', min: -100, max: 100 },
  { key: 'clarity', label: 'Clarity', min: -100, max: 100 },
  { key: 'dehaze', label: 'Dehaze', min: -100, max: 100 },
  { key: 'vignette', label: 'Vignette', min: -100, max: 100 },
  { key: 'grain', label: 'Grain', min: 0, max: 100 },
];

const CREATIVE_PARAMS: SliderDef[] = [
  { key: 'blur', label: 'Blur', min: 0, max: 20, step: 0.5 },
  { key: 'glow', label: 'Glow', min: 0, max: 100 },
  { key: 'fade', label: 'Fade', min: 0, max: 100 },
  { key: 'sepia', label: 'Sepia', min: 0, max: 100 },
  { key: 'duotone', label: 'Duotone', min: 0, max: 100 },
  { key: 'halftone', label: 'Halftone', min: 0, max: 100 },
  { key: 'pixelate', label: 'Pixelate', min: 0, max: 100 },
  { key: 'invert', label: 'Invert', min: 0, max: 100 },
];

const DETAIL_PARAMS: SliderDef[] = [
  { key: 'sharpen', label: 'Sharpen', min: 0, max: 100 },
  { key: 'noiseReduction', label: 'Noise', min: 0, max: 100 },
  { key: 'colorNoiseReduction', label: 'Color NR', min: 0, max: 100 },
  { key: 'sharpenRadius', label: 'Radius', min: 0.5, max: 5, step: 0.1, defaultVal: 1.5 },
  { key: 'sharpenDetail', label: 'Detail', min: 0, max: 100, defaultVal: 25 },
];

const CROP_ASPECTS: { id: CropAspectPreset; label: string }[] = [
  { id: 'free', label: 'Free' },
  { id: '1:1', label: '1:1' },
  { id: '4:5', label: '4:5' },
  { id: '16:9', label: '16:9' },
  { id: '9:16', label: '9:16' },
  { id: '3:2', label: '3:2' },
];

interface MaskSliderDef {
  key: keyof LocalMaskAdjustments;
  label: string;
  min: number;
  max: number;
  step?: number;
  trackVariant?: 'default' | 'temp' | 'tint' | 'saturation' | 'hue';
}

const MASK_ADJUST_PARAMS: MaskSliderDef[] = [
  { key: 'exposure', label: 'Exposure', min: -5, max: 5, step: 0.05 },
  { key: 'contrast', label: 'Contrast', min: -100, max: 100 },
  { key: 'highlights', label: 'Highlights', min: -100, max: 100 },
  { key: 'shadows', label: 'Shadows', min: -100, max: 100 },
  { key: 'temperature', label: 'Temp', min: -100, max: 100, trackVariant: 'temp' },
  { key: 'tint', label: 'Tint', min: -100, max: 100, trackVariant: 'tint' },
  { key: 'saturation', label: 'Sat', min: -100, max: 100, trackVariant: 'saturation' },
  { key: 'clarity', label: 'Clarity', min: -100, max: 100 },
  { key: 'dehaze', label: 'Dehaze', min: -100, max: 100 },
];

const THUMB_W = 104;
const THUMB_H = 72;

export interface MobilePhotoWorkspaceProps {
  projectName: string;
  docWidth: number;
  docHeight: number;
  theme: CanvasTheme;
  canUndo: boolean;
  canRedo: boolean;
  showBefore: boolean;
  pressHoldBefore: boolean;
  copiedEdits: CopiedPhotoEdits | null;
  layers: PhotoLayer[];
  targetImageLayer: ImageLayer | null;
  skyLayer: ImageLayer | null;
  colorPresets: SharedColorPreset[];
  cropRect: CropRect | null;
  cropAspect: CropAspectPreset;
  straightenDeg: number;
  activeTool: RetouchTool;
  brushSettings: RetouchBrushSettings;
  cloneSourcePickMode: boolean;
  bgRemovalStatus: string | null;
  skyReplaceStatus: string | null;
  selectedMaskId: string | null;
  showMaskOverlay: boolean;
  maskBrushRadius: number;
  projectPhotos: FilmstripPhotoItem[];
  activePhotoId: string;
  activeCategory: MobilePhotoCategory | null;
  onChangeActiveCategory: (cat: MobilePhotoCategory | null) => void;
  onBack: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onToggleBefore: () => void;
  onToggleTheme: () => void;
  onOpenExport: () => void;
  onImportImageClick: () => void;
  onCopyEdits: () => void;
  onPasteEdits: () => void;
  onResetAll: () => void;
  onAutoFix: () => void;
  onBeginEdit: () => void;
  onCommitEdit: () => void;
  onChangeAdjustment: <K extends keyof ColorAdjustments>(
    key: K,
    value: ColorAdjustments[K],
  ) => void;
  onPatchAdjustments: (patch: Partial<ColorAdjustments>) => void;
  onApplyColorPreset: (preset: SharedColorPreset) => void;
  onHoverColorPreset?: (preset: SharedColorPreset | null) => void;
  onChangeLutIntensity: (intensity: number) => void;
  onClearActiveLut: () => void;
  onImportCubeFile: (file: File) => void;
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
  onRotate90: (dir: -1 | 1) => void;
  onFlip: (axis: 'x' | 'y') => void;
  onChangeStraighten: (deg: number) => void;
  onApplyStraighten: () => void;
  onUpdateSkew: (skewX: number, skewY: number) => void;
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
  onUpdateBrushSettings: (patch: Partial<RetouchBrushSettings>) => void;
  onRequestCloneSourcePick: () => void;
  onUpdateSkinSmooth: (patch: Partial<SkinSmoothConfig>, recordHistory?: boolean) => void;
  onCreateMask: (kind: LocalMaskKind) => void;
  onSelectMask: (id: string | null) => void;
  onToggleMaskOverlay: () => void;
  onUpdateMask: (id: string, patch: Partial<PhotoLocalMask>, recordHistory?: boolean) => void;
  onUpdateMaskAdjustment: <K extends keyof LocalMaskAdjustments>(
    id: string,
    key: K,
    value: LocalMaskAdjustments[K],
  ) => void;
  onDeleteMask: (id: string) => void;
  onChangeMaskBrushRadius: (r: number) => void;
  onRemoveBackground: () => void;
  onUpdateLayerMask: (layerId: string, patch: Partial<LayerMaskData>, recordHistory?: boolean) => void;
  onRemoveLayerMask: (layerId: string) => void;
  onReplaceBackdrop: (
    mode: 'transparent' | 'solid' | 'gradient' | 'stock',
    payload?: { color?: string; color1?: string; color2?: string; stockUrl?: string; stockTitle?: string },
  ) => void;
  onReplaceSky: (preset?: SkyPreset) => void;
  onSelectSkyPreset: (preset: SkyPreset) => void;
  onUpdateSkyConfig: (patch: Partial<SkyLayerConfig>, recordHistory?: boolean) => void;
  onRemoveSkyLayer: () => void;
  onSelectProjectPhoto: (id: string) => void;
  onOpenStockAsBase: (item: PhotoLibraryItem) => void;
  children: ReactNode;
}

export function MobilePhotoWorkspace(props: MobilePhotoWorkspaceProps) {
  const {
    projectName,
    docWidth,
    docHeight,
    theme,
    canUndo,
    canRedo,
    showBefore,
    pressHoldBefore,
    copiedEdits,
    layers,
    targetImageLayer,
    skyLayer,
    colorPresets,
    cropRect,
    cropAspect,
    straightenDeg,
    activeTool,
    brushSettings,
    cloneSourcePickMode,
    bgRemovalStatus,
    skyReplaceStatus,
    selectedMaskId,
    showMaskOverlay,
    maskBrushRadius,
    projectPhotos,
    activePhotoId,
    activeCategory,
    onChangeActiveCategory,
    onBack,
    onUndo,
    onRedo,
    onToggleBefore,
    onToggleTheme,
    onOpenExport,
    onImportImageClick,
    onCopyEdits,
    onPasteEdits,
    onResetAll,
    onAutoFix,
    onBeginEdit,
    onCommitEdit,
    onChangeAdjustment,
    onPatchAdjustments,
    onApplyColorPreset,
    onHoverColorPreset,
    onChangeLutIntensity,
    onClearActiveLut,
    onImportCubeFile,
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
    onRotate90,
    onFlip,
    onChangeStraighten,
    onApplyStraighten,
    onUpdateSkew,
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
    upscaleScale = 2,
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
    onUpdateBrushSettings,
    onRequestCloneSourcePick,
    onUpdateSkinSmooth,
    onCreateMask,
    onSelectMask,
    onToggleMaskOverlay,
    onUpdateMask,
    onUpdateMaskAdjustment,
    onDeleteMask,
    onChangeMaskBrushRadius,
    onRemoveBackground,
    onUpdateLayerMask,
    onRemoveLayerMask,
    onReplaceBackdrop,
    onReplaceSky,
    onSelectSkyPreset,
    onUpdateSkyConfig,
    onRemoveSkyLayer,
    onSelectProjectPhoto,
    onOpenStockAsBase,
    children,
  } = props;

  const railRef = useRef<HTMLDivElement | null>(null);
  const cubeInputRef = useRef<HTMLInputElement | null>(null);

  const [railFadeLeft, setRailFadeLeft] = useState(false);
  const [railFadeRight, setRailFadeRight] = useState(true);
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [infoSheetOpen, setInfoSheetOpen] = useState(false);
  const [librarySheetOpen, setLibrarySheetOpen] = useState(false);
  const [autoFlash, setAutoFlash] = useState(false);

  // Per-category active sub-tools
  const [lightSub, setLightSub] = useState<string>('exposure');
  const [colorSub, setColorSub] = useState<string>('temperature');
  const [effectsMode, setEffectsMode] = useState<
    | 'standard'
    | 'creative'
    | 'lens-blur'
    | 'relight'
    | 'face-restore'
    | 'denoise'
    | 'colorize'
    | 'scratch-repair'
    | 'auto-restore'
  >('standard');
  const [lensBlurParam, setLensBlurParam] = useState<
    'blurStrength' | 'focusDistance' | 'focusRange'
  >('blurStrength');
  const [relightParam, setRelightParam] = useState<
    'intensity' | 'lightDepth' | 'radius' | 'ambientBalance'
  >('intensity');
  const [faceRestoreParam, setFaceRestoreParam] = useState<'strength' | 'eyeCrispness'>('strength');
  const [denoiseParam, setDenoiseParam] = useState<'strength' | 'preserveDetail' | 'colorNoise'>(
    'strength',
  );
  const [effectsSub, setEffectsSub] = useState<string>('texture');
  const [creativeSub, setCreativeSub] = useState<string>('blur');
  const [detailSub, setDetailSub] = useState<string>('sharpen');
  const [opticsSub, setOpticsSub] = useState<'chromaticAberration' | 'lens' | 'vignette' | 'skewX' | 'skewY'>('chromaticAberration');
  const [retouchSub, setRetouchSub] = useState<'skin' | 'heal' | 'clone' | 'brush' | 'eraser'>('skin');
  const [skinParam, setSkinParam] = useState<'amount' | 'texture'>('amount');
  const [maskView, setMaskView] = useState<'local' | 'sky' | 'bg'>('local');
  const [maskParam, setMaskParam] = useState<keyof LocalMaskAdjustments | 'feather' | 'brushSize'>('exposure');
  const [skyParam, setSkyParam] = useState<'brightness' | 'temperature' | 'fadeEdge' | 'foregroundLighting'>('brightness');
  const [bgParam, setBgParam] = useState<'feather' | 'edgeShift' | 'decontaminate'>('feather');

  // Live preset thumbnails computed purely client-side from current photo
  const [presetThumbs, setPresetThumbs] = useState<Record<string, string>>({});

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

  const localMasks = targetImageLayer?.localMasks ?? [];
  const activeMask = useMemo(
    () => localMasks.find((m) => m.id === selectedMaskId) ?? localMasks[0] ?? null,
    [localMasks, selectedMaskId],
  );

  // Generate live photo-only thumbnails when Presets strip is opened
  useEffect(() => {
    if (activeCategory !== 'presets' || !targetImageLayer?.src) return;
    let cancelled = false;
    loadHtmlImage(targetImageLayer.src)
      .then((img) => {
        if (cancelled) return;
        const baseCanvas = document.createElement('canvas');
        baseCanvas.width = THUMB_W;
        baseCanvas.height = THUMB_H;
        const bctx = baseCanvas.getContext('2d');
        if (!bctx) return;

        const iw = Math.max(1, img.naturalWidth || img.width);
        const ih = Math.max(1, img.naturalHeight || img.height);
        const scale = Math.max(THUMB_W / iw, THUMB_H / ih);
        const dw = iw * scale;
        const dh = ih * scale;
        bctx.drawImage(img, (THUMB_W - dw) / 2, (THUMB_H - dh) / 2, dw, dh);

        const processor = getColorGradingProcessor();
        const workCanvas = document.createElement('canvas');
        workCanvas.width = THUMB_W;
        workCanvas.height = THUMB_H;

        const next: Record<string, string> = {};
        for (const preset of colorPresets) {
          if (cancelled) return;
          try {
            const pAdj = preset.cubeLut
              ? { ...DEFAULT_ADJUSTMENTS }
              : { ...DEFAULT_ADJUSTMENTS, ...scalePhotoAdjustments(preset.photoAdjustments, 100) };
            const lutState = preset.cubeLut
              ? { id: preset.id, name: preset.name, intensity: 100, cubeLut: preset.cubeLut }
              : null;
            const graded = processor.process(baseCanvas, pAdj, workCanvas, lutState);
            next[preset.id] = graded.toDataURL('image/jpeg', 0.8);
          } catch {
            try {
              next[preset.id] = baseCanvas.toDataURL('image/jpeg', 0.78);
            } catch {
              // ignore
            }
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
  }, [activeCategory, targetImageLayer?.src, colorPresets]);

  // Bottom rail scroll fade hints
  const updateRailFades = useCallback(() => {
    const el = railRef.current;
    if (!el) return;
    setRailFadeLeft(el.scrollLeft > 6);
    setRailFadeRight(el.scrollLeft + el.clientWidth < el.scrollWidth - 6);
  }, []);

  useEffect(() => {
    updateRailFades();
    window.addEventListener('resize', updateRailFades);
    return () => window.removeEventListener('resize', updateRailFades);
  }, [updateRailFades]);

  // Category non-zero edit indicators
  const editedDots = useMemo(() => {
    const curve = adj.toneCurve;
    const hasCurve = Boolean(
      curve &&
        (['rgb', 'r', 'g', 'b'] as const).some((ch) => {
          const pts = curve[ch];
          return pts.some(([x, y]) => Math.abs(x - y) > 0.012);
        }),
    );
    const hasLight =
      hasCurve ||
      LIGHT_PARAMS.some((p) => Math.abs(((adj[p.key] as number | undefined) ?? 0) - (p.defaultVal ?? 0)) > 0.01);
    const hasColor =
      (adj.grayscale ?? 0) > 0 ||
      COLOR_PARAMS.some((p) => Math.abs(((adj[p.key] as number | undefined) ?? 0) - (p.defaultVal ?? 0)) > 0.01);
    const hasEffects =
      EFFECTS_PARAMS.some((p) => Math.abs(((adj[p.key] as number | undefined) ?? 0) - (p.defaultVal ?? 0)) > 0.01) ||
      CREATIVE_PARAMS.some((p) => Math.abs(((adj[p.key] as number | undefined) ?? 0) - (p.defaultVal ?? 0)) > 0.01);
    const hasDetail = DETAIL_PARAMS.some(
      (p) => Math.abs(((adj[p.key] as number | undefined) ?? (p.defaultVal ?? 0)) - (p.defaultVal ?? 0)) > 0.01,
    );
    const hasOptics =
      (adj.chromaticAberration ?? 0) > 0 ||
      Math.abs(targetImageLayer?.skewX ?? 0) > 0 ||
      Math.abs(targetImageLayer?.skewY ?? 0) > 0;
    const hasRetouch = Boolean(skinSmooth.enabled);
    const hasCrop = Boolean(
      cropRect ||
        Math.abs(straightenDeg) > 0.05 ||
        (targetImageLayer && (targetImageLayer.rotation !== 0 || targetImageLayer.flipX || targetImageLayer.flipY)),
    );
    const hasPresets = Boolean(targetImageLayer?.activeLut);
    const hasMask = Boolean(
      localMasks.length > 0 ||
        targetImageLayer?.mask?.maskDataUrl ||
        skyLayer,
    );
    const hasAi = Boolean(
      lensBlur.enabled ||
        faceRestore.enabled ||
        aiDenoise.enabled ||
        colorize.enabled ||
        scratchRepair.enabled ||
        targetImageLayer?.mask?.enabled ||
        skyLayer ||
        autopilotReport,
    );
    return {
      ai: hasAi,
      presets: hasPresets,
      crop: hasCrop,
      light: hasLight,
      color: hasColor,
      effects: hasEffects,
      detail: hasDetail,
      optics: hasOptics,
      retouch: hasRetouch,
      mask: hasMask,
    };
  }, [
    adj,
    targetImageLayer,
    skinSmooth.enabled,
    cropRect,
    straightenDeg,
    localMasks.length,
    skyLayer,
    lensBlur.enabled,
    faceRestore.enabled,
    aiDenoise.enabled,
    colorize.enabled,
    scratchRepair.enabled,
    autopilotReport,
  ]);

  const hasAnyEdits =
    !isNeutralAdjustments(adj) ||
    Boolean(targetImageLayer?.activeLut) ||
    hasActiveLocalMasks(localMasks) ||
    Boolean(skinSmooth.enabled);

  const isBw = (adj.grayscale ?? 0) >= 99;
  const lensCorrectionOn =
    (adj.chromaticAberration ?? 0) === 0 &&
    (adj.vignette ?? 0) <= -12 &&
    Math.abs(adj.clarity ?? 0) >= 0;

  const handleToggleCategory = (cat: MobilePhotoCategory) => {
    setMoreMenuOpen(false);
    if (activeCategory === cat) {
      // Tap again to collapse so user can inspect the full photo
      if (cat === 'crop' && cropRect) {
        onCancelCrop();
      }
      if (activeTool !== 'select') {
        onSelectTool('select');
      }
      onChangeActiveCategory(null);
      return;
    }

    // Exiting previous category cleanly
    if (activeCategory === 'crop' && cropRect) {
      onCancelCrop();
    }
    if (cat !== 'retouch' && cat !== 'mask' && activeTool !== 'select') {
      onSelectTool('select');
    }

    onChangeActiveCategory(cat);

    if (cat === 'crop' && !cropRect) {
      onStartCrop();
    } else if (cat === 'retouch') {
      if (retouchSub === 'heal') onSelectTool('spot-heal');
      else if (retouchSub === 'clone') onSelectTool('clone-stamp');
      else if (retouchSub === 'brush') onSelectTool('brush');
      else if (retouchSub === 'eraser') onSelectTool('eraser');
      else if (retouchSub === 'skin' && skinSmooth.enabled && skinSmooth.brushMode) {
        onSelectTool('skin-smooth-brush');
      } else {
        onSelectTool('select');
      }
    } else if (cat === 'mask') {
      if (activeMask?.kind === 'brush') {
        onSelectTool('mask-brush');
      }
    }
  };

  const handleAutoTap = () => {
    setMoreMenuOpen(false);
    setAutoFlash(true);
    onAutoFix();
    window.setTimeout(() => setAutoFlash(false), 550);
  };

  const effectiveBefore = showBefore || pressHoldBefore;
  const mp = targetImageLayer
    ? ((targetImageLayer.naturalWidth * targetImageLayer.naturalHeight) / 1_000_000).toFixed(1)
    : ((docWidth * docHeight) / 1_000_000).toFixed(1);

  // Active slider descriptor for Light / Color / Effects / Detail
  const renderAdjustmentSlider = (defs: SliderDef[], selectedKey: string) => {
    const spec = defs.find((d) => d.key === selectedKey) ?? defs[0];
    const fallback = spec.defaultVal ?? 0;
    const val = (adj[spec.key] as number | undefined) ?? fallback;
    return (
      <MobilePhotoSlider
        id={`photo-mobile-slider-${spec.key}`}
        label={spec.label}
        value={val}
        min={spec.min}
        max={spec.max}
        step={spec.step ?? 1}
        defaultValue={fallback}
        disabled={effectiveBefore || !targetImageLayer}
        trackVariant={spec.trackVariant ?? 'default'}
        formatValue={spec.formatValue}
        onBeginEdit={onBeginEdit}
        onChange={(num) => {
          if (spec.key === 'temperature' || spec.key === 'tint') {
            onPatchAdjustments({ [spec.key]: num, whiteBalance: 'custom' });
          } else {
            onChangeAdjustment(spec.key, num as never);
          }
        }}
        onCommitEdit={onCommitEdit}
      />
    );
  };

  const renderContextualStrip = () => {
    if (!activeCategory) return null;

    if (activeCategory === 'presets') {
      const activeLut = targetImageLayer?.activeLut ?? null;
      return (
        <section
          className="lr-m-context-strip"
          data-testid="mobile-context-strip"
          data-category="presets"
          aria-label="Presets"
        >
          <input
            ref={cubeInputRef}
            type="file"
            accept=".cube,text/plain"
            style={{ display: 'none' }}
            onChange={(e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (f) onImportCubeFile(f);
            }}
          />
          {activeLut && (
            <MobilePhotoSlider
              id="photo-mobile-slider-lut-intensity"
              label={`${activeLut.name} Intensity`}
              value={activeLut.intensity}
              min={0}
              max={100}
              step={1}
              defaultValue={100}
              disabled={effectiveBefore}
              formatValue={(v) => `${Math.round(v)}%`}
              onBeginEdit={onBeginEdit}
              onChange={onChangeLutIntensity}
              onCommitEdit={onCommitEdit}
            />
          )}
          <div className="lr-m-preset-strip" data-testid="mobile-preset-strip">
            <button
              type="button"
              className={`lr-m-preset-thumb-btn ${!activeLut ? 'active' : ''}`}
              onClick={onClearActiveLut}
            >
              <span className="lr-m-preset-thumb-img">
                {targetImageLayer?.src && (
                  <img
                    src={targetImageLayer.src}
                    alt="Original"
                    crossOrigin={
                      targetImageLayer.src.startsWith('data:') || targetImageLayer.src.startsWith('blob:')
                        ? undefined
                        : 'anonymous'
                    }
                    draggable={false}
                  />
                )}
              </span>
              <span className="lr-m-preset-name">Original</span>
            </button>
            {colorPresets.map((preset) => {
              const isAct = activeLut?.id === preset.id;
              const thumb = presetThumbs[preset.id] ?? targetImageLayer?.src ?? '';
              return (
                <button
                  key={preset.id}
                  id={`photo-mobile-preset-${preset.id}`}
                  type="button"
                  className={`lr-m-preset-thumb-btn ${isAct ? 'active' : ''}`}
                  onPointerEnter={() => onHoverColorPreset?.(preset)}
                  onPointerDown={() => onHoverColorPreset?.(preset)}
                  onPointerLeave={() => onHoverColorPreset?.(null)}
                  onPointerCancel={() => onHoverColorPreset?.(null)}
                  onClick={() => {
                    onHoverColorPreset?.(null);
                    onApplyColorPreset(preset);
                  }}
                >
                  <span className="lr-m-preset-thumb-img">
                    {thumb && (
                      <img
                        src={thumb}
                        alt={preset.name}
                        crossOrigin={
                          thumb.startsWith('data:') || thumb.startsWith('blob:')
                            ? undefined
                            : 'anonymous'
                        }
                        draggable={false}
                      />
                    )}
                    {isAct && (
                      <span className="lr-m-preset-check" aria-hidden="true">
                        <Check size={10} />
                      </span>
                    )}
                  </span>
                  <span className="lr-m-preset-name">{preset.name}</span>
                </button>
              );
            })}
            <button
              type="button"
              className="lr-m-preset-thumb-btn is-import"
              onClick={() => cubeInputRef.current?.click()}
            >
              <span className="lr-m-preset-thumb-img is-cube-add">
                <Upload size={16} />
              </span>
              <span className="lr-m-preset-name">.cube</span>
            </button>
          </div>
        </section>
      );
    }

    if (activeCategory === 'crop') {
      const expandTargetText =
        expandActive && expandPadding && targetImageLayer
          ? `${targetImageLayer.naturalWidth + expandPadding.left + expandPadding.right} × ${targetImageLayer.naturalHeight + expandPadding.top + expandPadding.bottom}px · Best for skies, walls & simple backdrops`
          : 'Best for skies, walls & simple backdrops';
      return (
        <section
          className="lr-m-context-strip"
          data-testid="mobile-context-strip"
          data-category="crop"
          aria-label={expandActive ? 'Background Extend' : 'Crop and Straighten'}
        >
          {expandActive ? (
            <div
              className="lr-m-status-row"
              role="status"
              aria-live="polite"
              data-testid="mobile-expand-status"
            >
              {expandStatus ?? expandTargetText}
            </div>
          ) : (
            <MobilePhotoSlider
              id="photo-mobile-slider-straighten"
              label="Straighten"
              value={straightenDeg}
              min={-45}
              max={45}
              step={0.5}
              defaultValue={0}
              formatValue={(v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}°`}
              onChange={onChangeStraighten}
            />
          )}
          <div className="lr-m-sub-row">
            <div className="lr-m-chip-scroll">
              {onToggleExpand && (
                <button
                  id="photo-mobile-expand-toggle"
                  type="button"
                  className={`lr-m-sub-chip ${expandActive ? 'active' : ''}`}
                  disabled={expandBusy || !targetImageLayer}
                  onClick={() => onToggleExpand(!expandActive)}
                >
                  Extend
                </button>
              )}
              {expandActive && onSelectExpandPreset ? (
                <>
                  <span className="lr-m-sub-sep" aria-hidden="true" />
                  {(['16:9', '9:16', '1:1', '4:5', '+20%'] as CanvasExpandPreset[]).map((preset) => (
                    <button
                      key={preset}
                      id={`photo-mobile-expand-${preset.replace(/[^a-z0-9]/gi, '')}`}
                      type="button"
                      className={`lr-m-sub-chip ${expandPreset === preset ? 'active' : ''}`}
                      disabled={expandBusy}
                      onClick={() => onSelectExpandPreset(preset)}
                    >
                      {preset}
                    </button>
                  ))}
                </>
              ) : (
                <>
                  {CROP_ASPECTS.map((a) => (
                    <button
                      key={a.id}
                      id={`photo-mobile-aspect-${a.id.replace(':', '-')}`}
                      type="button"
                      className={`lr-m-sub-chip ${cropAspect === a.id ? 'active' : ''}`}
                      onClick={() => {
                        if (!cropRect) onStartCrop();
                        onChangeCropAspect(a.id);
                      }}
                    >
                      {a.label}
                    </button>
                  ))}
                  <span className="lr-m-sub-sep" aria-hidden="true" />
                  <button
                    type="button"
                    className="lr-m-sub-icon-chip"
                    onClick={() => onRotate90(-1)}
                    aria-label="Rotate 90 degrees counter-clockwise"
                    title="Rotate 90° CCW"
                  >
                    <RotateCcw size={14} />
                  </button>
                  <button
                    type="button"
                    className="lr-m-sub-icon-chip"
                    onClick={() => onRotate90(1)}
                    aria-label="Rotate 90 degrees clockwise"
                    title="Rotate 90° CW"
                  >
                    <RotateCw size={14} />
                  </button>
                  <button
                    type="button"
                    className="lr-m-sub-icon-chip"
                    onClick={() => onFlip('x')}
                    aria-label="Flip horizontally"
                    title="Flip H"
                  >
                    <FlipHorizontal2 size={14} />
                  </button>
                  <button
                    type="button"
                    className="lr-m-sub-icon-chip"
                    onClick={() => onFlip('y')}
                    aria-label="Flip vertically"
                    title="Flip V"
                  >
                    <FlipVertical2 size={14} />
                  </button>
                </>
              )}
            </div>
            <div className="lr-m-crop-confirm">
              <button
                type="button"
                className="lr-m-mini-action"
                onClick={() => {
                  if (expandActive) {
                    onCancelExpand?.();
                    return;
                  }
                  if (cropRect) onCancelCrop();
                  if (Math.abs(straightenDeg) > 0.05) onChangeStraighten(0);
                  onChangeActiveCategory(null);
                }}
                aria-label={expandActive ? 'Cancel extend' : 'Cancel crop'}
              >
                <X size={15} />
              </button>
              <button
                id={expandActive ? 'photo-mobile-expand-apply' : 'photo-mobile-crop-apply'}
                type="button"
                className="lr-m-mini-action primary"
                disabled={expandActive && (expandBusy || !targetImageLayer)}
                onClick={() => {
                  if (expandActive) {
                    onApplyExpand?.();
                    return;
                  }
                  if (Math.abs(straightenDeg) > 0.05) onApplyStraighten();
                  if (cropRect) onApplyCrop();
                  onChangeActiveCategory(null);
                }}
                aria-label={expandActive ? 'Extend background' : 'Apply crop'}
              >
                <Check size={15} />
              </button>
            </div>
          </div>
        </section>
      );
    }

    if (activeCategory === 'light') {
      const showCurve = lightSub === 'curve';
      return (
        <section
          className="lr-m-context-strip"
          data-testid="mobile-context-strip"
          data-category="light"
          aria-label="Light Adjustments"
        >
          {showCurve ? (
            <div className="lr-m-curve-wrap">
              <ToneCurveEditor
                curve={adj.toneCurve}
                onBeginEdit={onBeginEdit}
                onChange={(next: ToneCurveData) => onChangeAdjustment('toneCurve', next)}
              />
            </div>
          ) : (
            renderAdjustmentSlider(LIGHT_PARAMS, lightSub)
          )}
          <div className="lr-m-chip-scroll">
            {LIGHT_PARAMS.map((p) => {
              const val = (adj[p.key] as number | undefined) ?? (p.defaultVal ?? 0);
              const mod = Math.abs(val - (p.defaultVal ?? 0)) > 0.01;
              return (
                <button
                  key={p.key}
                  id={`photo-mobile-sub-${p.key}`}
                  type="button"
                  className={`lr-m-sub-chip ${lightSub === p.key ? 'active' : ''}`}
                  onClick={() => setLightSub(p.key)}
                >
                  <span>{p.label}</span>
                  {mod && <i className="lr-m-chip-dot" aria-hidden="true" />}
                </button>
              );
            })}
            <button
              id="photo-mobile-sub-curve"
              type="button"
              className={`lr-m-sub-chip is-toggle ${showCurve ? 'active' : ''}`}
              onClick={() => setLightSub(showCurve ? 'exposure' : 'curve')}
            >
              Curve
            </button>
          </div>
        </section>
      );
    }

    if (activeCategory === 'color') {
      return (
        <section
          className="lr-m-context-strip"
          data-testid="mobile-context-strip"
          data-category="color"
          aria-label="Color Adjustments"
        >
          {renderAdjustmentSlider(COLOR_PARAMS, colorSub)}
          <div className="lr-m-chip-scroll">
            {COLOR_PARAMS.map((p) => {
              const val = (adj[p.key] as number | undefined) ?? (p.defaultVal ?? 0);
              const mod = Math.abs(val - (p.defaultVal ?? 0)) > 0.01;
              return (
                <button
                  key={p.key}
                  id={`photo-mobile-sub-${p.key}`}
                  type="button"
                  className={`lr-m-sub-chip ${colorSub === p.key ? 'active' : ''}`}
                  onClick={() => setColorSub(p.key)}
                >
                  <span>{p.label}</span>
                  {mod && <i className="lr-m-chip-dot" aria-hidden="true" />}
                </button>
              );
            })}
            <button
              id="photo-mobile-sub-bw"
              type="button"
              className={`lr-m-sub-chip is-toggle ${isBw ? 'active' : ''}`}
              aria-pressed={isBw}
              onClick={() => {
                onBeginEdit();
                onPatchAdjustments(
                  isBw
                    ? { grayscale: 0, profile: 'color' }
                    : { grayscale: 100, profile: 'monochrome' },
                );
                onCommitEdit();
              }}
            >
              B&amp;W
            </button>
          </div>
        </section>
      );
    }

    if (activeCategory === 'effects') {
      if (effectsMode === 'lens-blur') {
        const paramLabel =
          lensBlurParam === 'blurStrength'
            ? 'Blur'
            : lensBlurParam === 'focusDistance'
              ? 'Focus'
              : 'Range';
        const paramValue =
          lensBlurParam === 'blurStrength'
            ? lensBlur.blurStrength
            : lensBlurParam === 'focusDistance'
              ? lensBlur.focusDistance
              : lensBlur.focusRange;
        const paramDefault =
          lensBlurParam === 'blurStrength'
            ? DEFAULT_LENS_BLUR.blurStrength
            : lensBlurParam === 'focusDistance'
              ? DEFAULT_LENS_BLUR.focusDistance
              : DEFAULT_LENS_BLUR.focusRange;

        return (
          <section
            className="lr-m-context-strip"
            data-testid="mobile-context-strip"
            data-category="effects"
            aria-label="AI Lens Blur"
          >
            <div
              className="lr-m-status-row"
              role="status"
              aria-live="polite"
              style={{
                minHeight: 18,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '0 14px',
                fontSize: 11,
                color: '#93c5fd',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              {lensBlurStatus ?? ''}
            </div>
            <MobilePhotoSlider
              id={`photo-mobile-slider-lens-${lensBlurParam}`}
              label={paramLabel}
              value={paramValue}
              min={0}
              max={100}
              step={1}
              defaultValue={paramDefault}
              disabled={!targetImageLayer || lensBlurBusy || !lensBlur.enabled}
              formatValue={(v) => `${Math.round(v)}`}
              onChange={(v) => onUpdateLensBlur?.({ [lensBlurParam]: v })}
            />
            <div className="lr-m-chip-scroll">
              <button
                type="button"
                className="lr-m-sub-chip is-toggle"
                onClick={() => setEffectsMode('standard')}
              >
                ← Effects
              </button>
              <button
                type="button"
                className={`lr-m-sub-chip is-toggle ${lensBlur.enabled ? 'active' : ''}`}
                disabled={!targetImageLayer || lensBlurBusy}
                onClick={() => onToggleLensBlur?.(!lensBlur.enabled)}
              >
                {lensBlur.enabled ? 'On' : 'Off'}
              </button>
              <button
                type="button"
                className={`lr-m-sub-chip ${lensBlurParam === 'blurStrength' ? 'active' : ''}`}
                onClick={() => setLensBlurParam('blurStrength')}
              >
                Blur
              </button>
              <button
                type="button"
                className={`lr-m-sub-chip ${lensBlurParam === 'focusDistance' ? 'active' : ''}`}
                onClick={() => setLensBlurParam('focusDistance')}
              >
                Focus
              </button>
              <button
                type="button"
                className={`lr-m-sub-chip ${lensBlurParam === 'focusRange' ? 'active' : ''}`}
                onClick={() => setLensBlurParam('focusRange')}
              >
                Range
              </button>
              <button
                type="button"
                className={`lr-m-sub-chip is-toggle ${activeTool === 'lens-focus-picker' ? 'active' : ''}`}
                disabled={!lensBlur.enabled || lensBlurBusy}
                onClick={() =>
                  onSelectTool(
                    activeTool === 'lens-focus-picker' ? 'select' : 'lens-focus-picker',
                  )
                }
              >
                <MousePointerClick size={12} />
                <span>Focus</span>
              </button>
              {lensBlur.enabled && (
                <>
                  <button
                    type="button"
                    className="lr-m-sub-chip"
                    disabled={lensBlurBusy}
                    onClick={onResetLensBlur}
                  >
                    <RotateCcw size={12} />
                    <span>Reset</span>
                  </button>
                  <button
                    type="button"
                    className="lr-m-sub-chip active"
                    disabled={lensBlurBusy}
                    onClick={onApplyLensBlur}
                  >
                    <Check size={12} />
                    <span>Apply</span>
                  </button>
                </>
              )}
            </div>
          </section>
        );
      }

      if (effectsMode === 'relight' && onToggleDepthRelight) {
        const relightLabel =
          relightParam === 'intensity'
            ? 'Intensity'
            : relightParam === 'lightDepth'
              ? 'Depth Plane'
              : relightParam === 'radius'
                ? 'Radius'
                : 'Ambient';
        const relightVal =
          relightParam === 'intensity'
            ? depthRelight.intensity
            : relightParam === 'lightDepth'
              ? depthRelight.lightDepth
              : relightParam === 'radius'
                ? depthRelight.radius
                : depthRelight.ambientBalance;
        const relightMin = relightParam === 'radius' ? 10 : relightParam === 'ambientBalance' ? -50 : 0;
        const relightMax = relightParam === 'ambientBalance' ? 50 : 100;
        const relightDefault =
          relightParam === 'intensity'
            ? DEFAULT_DEPTH_RELIGHT.intensity
            : relightParam === 'lightDepth'
              ? DEFAULT_DEPTH_RELIGHT.lightDepth
              : relightParam === 'radius'
                ? DEFAULT_DEPTH_RELIGHT.radius
                : DEFAULT_DEPTH_RELIGHT.ambientBalance;
        return (
          <section
            className="lr-m-context-strip"
            data-testid="mobile-context-strip"
            data-category="relight"
            aria-label="3D Relight"
          >
            <div className="lr-m-status-slot" role="status" aria-live="polite">
              {depthRelightStatus ?? ''}
            </div>
            <MobilePhotoSlider
              id={`photo-mobile-slider-relight-${relightParam}`}
              label={relightLabel}
              value={relightVal}
              min={relightMin}
              max={relightMax}
              step={1}
              defaultValue={relightDefault}
              disabled={!targetImageLayer || depthRelightBusy || !depthRelight.enabled}
              onChange={(v) => onUpdateDepthRelight?.({ [relightParam]: v })}
            />
            <div className="lr-m-chip-scroll">
              <button
                type="button"
                className="lr-m-sub-chip"
                onClick={() => setEffectsMode('standard')}
              >
                <span>Back</span>
              </button>
              <button
                type="button"
                className={`lr-m-sub-chip is-toggle ${depthRelight.enabled ? 'active' : ''}`}
                disabled={!targetImageLayer || depthRelightBusy}
                onClick={() => onToggleDepthRelight(!depthRelight.enabled)}
              >
                {depthRelight.enabled ? 'On' : 'Off'}
              </button>
              <button
                type="button"
                className={`lr-m-sub-chip ${relightParam === 'intensity' ? 'active' : ''}`}
                onClick={() => setRelightParam('intensity')}
              >
                <span>Intensity</span>
              </button>
              <button
                type="button"
                className={`lr-m-sub-chip ${relightParam === 'lightDepth' ? 'active' : ''}`}
                onClick={() => setRelightParam('lightDepth')}
              >
                <span>Depth</span>
              </button>
              <button
                type="button"
                className={`lr-m-sub-chip ${relightParam === 'radius' ? 'active' : ''}`}
                onClick={() => setRelightParam('radius')}
              >
                <span>Radius</span>
              </button>
              <button
                type="button"
                className={`lr-m-sub-chip ${relightParam === 'ambientBalance' ? 'active' : ''}`}
                onClick={() => setRelightParam('ambientBalance')}
              >
                <span>Ambient</span>
              </button>
              {RELIGHT_COLOR_PRESETS.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className={`lr-m-sub-chip ${
                    depthRelight.lightColor.toLowerCase() === preset.hex.toLowerCase() ? 'active' : ''
                  }`}
                  disabled={!depthRelight.enabled || depthRelightBusy}
                  onClick={() => onUpdateDepthRelight?.({ lightColor: preset.hex })}
                >
                  <span
                    style={{
                      width: 10,
                      height: 10,
                      borderRadius: 999,
                      backgroundColor: preset.hex,
                      border: '1px solid rgba(255,255,255,0.35)',
                      display: 'inline-block',
                    }}
                  />
                  <span>{preset.label}</span>
                </button>
              ))}
              {depthRelight.enabled && (
                <>
                  <button
                    type="button"
                    className="lr-m-sub-chip"
                    disabled={depthRelightBusy}
                    onClick={onResetDepthRelight}
                  >
                    <RotateCcw size={12} />
                    <span>Reset</span>
                  </button>
                  <button
                    type="button"
                    className="lr-m-sub-chip active"
                    disabled={depthRelightBusy}
                    onClick={onApplyDepthRelight}
                  >
                    <Check size={12} />
                    <span>Apply</span>
                  </button>
                </>
              )}
            </div>
          </section>
        );
      }

      if (effectsMode === 'face-restore' && onToggleFaceRestore) {
        const label = faceRestoreParam === 'strength' ? 'Strength' : 'Eye Crispness';
        const val =
          faceRestoreParam === 'strength' ? faceRestore.strength : faceRestore.eyeCrispness;
        const defVal =
          faceRestoreParam === 'strength'
            ? DEFAULT_FACE_RESTORE.strength
            : DEFAULT_FACE_RESTORE.eyeCrispness;
        return (
          <section
            className="lr-m-context-strip"
            data-testid="mobile-context-strip"
            data-category="face-restore"
            aria-label="Face Recovery"
          >
            <div className="lr-m-status-slot" role="status" aria-live="polite">
              {faceRestoreStatus ??
                (faceRestore.enabled
                  ? `${faceRestore.detectedFaces} ${faceRestore.detectedFaces === 1 ? 'face' : 'faces'} detected`
                  : '')}
            </div>
            <MobilePhotoSlider
              id={`photo-mobile-slider-face-${faceRestoreParam}`}
              label={label}
              value={val}
              min={0}
              max={100}
              step={1}
              defaultValue={defVal}
              disabled={!targetImageLayer || faceRestoreBusy || !faceRestore.enabled}
              onChange={(v) => onUpdateFaceRestore?.({ [faceRestoreParam]: v })}
            />
            <div className="lr-m-chip-scroll">
              <button
                type="button"
                className="lr-m-sub-chip"
                onClick={() => setEffectsMode('standard')}
              >
                <span>Back</span>
              </button>
              <button
                type="button"
                className={`lr-m-sub-chip is-toggle ${faceRestore.enabled ? 'active' : ''}`}
                disabled={!targetImageLayer || faceRestoreBusy}
                onClick={() => onToggleFaceRestore(!faceRestore.enabled)}
              >
                {faceRestore.enabled ? 'On' : 'Off'}
              </button>
              <button
                type="button"
                className={`lr-m-sub-chip ${faceRestoreParam === 'strength' ? 'active' : ''}`}
                onClick={() => setFaceRestoreParam('strength')}
              >
                <span>Strength</span>
              </button>
              <button
                type="button"
                className={`lr-m-sub-chip ${faceRestoreParam === 'eyeCrispness' ? 'active' : ''}`}
                onClick={() => setFaceRestoreParam('eyeCrispness')}
              >
                <span>Eyes</span>
              </button>
              {faceRestore.enabled && (
                <>
                  <button
                    type="button"
                    className="lr-m-sub-chip"
                    disabled={faceRestoreBusy}
                    onClick={onResetFaceRestore}
                  >
                    <RotateCcw size={12} />
                    <span>Reset</span>
                  </button>
                  <button
                    type="button"
                    className="lr-m-sub-chip active"
                    disabled={faceRestoreBusy || faceRestore.detectedFaces === 0}
                    onClick={onApplyFaceRestore}
                  >
                    <Check size={12} />
                    <span>Apply</span>
                  </button>
                </>
              )}
            </div>
          </section>
        );
      }

      if (effectsMode === 'denoise' && onToggleAiDenoise) {
        const label =
          denoiseParam === 'strength'
            ? 'Strength'
            : denoiseParam === 'preserveDetail'
              ? 'Detail'
              : 'Chroma';
        const val =
          denoiseParam === 'strength'
            ? aiDenoise.strength
            : denoiseParam === 'preserveDetail'
              ? aiDenoise.preserveDetail
              : aiDenoise.colorNoise;
        const defVal =
          denoiseParam === 'strength'
            ? DEFAULT_AI_DENOISE.strength
            : denoiseParam === 'preserveDetail'
              ? DEFAULT_AI_DENOISE.preserveDetail
              : DEFAULT_AI_DENOISE.colorNoise;
        return (
          <section
            className="lr-m-context-strip"
            data-testid="mobile-context-strip"
            data-category="denoise"
            aria-label="AI Denoise"
          >
            <div className="lr-m-status-slot" role="status" aria-live="polite">
              {aiDenoiseStatus ?? ''}
            </div>
            <MobilePhotoSlider
              id={`photo-mobile-slider-denoise-${denoiseParam}`}
              label={label}
              value={val}
              min={0}
              max={100}
              step={1}
              defaultValue={defVal}
              disabled={!targetImageLayer || !aiDenoise.enabled}
              onChange={(v) => onUpdateAiDenoise?.({ [denoiseParam]: v })}
            />
            <div className="lr-m-chip-scroll">
              <button
                type="button"
                className="lr-m-sub-chip"
                onClick={() => setEffectsMode('standard')}
              >
                <span>Back</span>
              </button>
              <button
                type="button"
                className={`lr-m-sub-chip is-toggle ${aiDenoise.enabled ? 'active' : ''}`}
                disabled={!targetImageLayer}
                onClick={() => onToggleAiDenoise(!aiDenoise.enabled)}
              >
                {aiDenoise.enabled ? 'On' : 'Off'}
              </button>
              <button
                type="button"
                className={`lr-m-sub-chip ${denoiseParam === 'strength' ? 'active' : ''}`}
                onClick={() => setDenoiseParam('strength')}
              >
                <span>Strength</span>
              </button>
              <button
                type="button"
                className={`lr-m-sub-chip ${denoiseParam === 'preserveDetail' ? 'active' : ''}`}
                onClick={() => setDenoiseParam('preserveDetail')}
              >
                <span>Detail</span>
              </button>
              <button
                type="button"
                className={`lr-m-sub-chip ${denoiseParam === 'colorNoise' ? 'active' : ''}`}
                onClick={() => setDenoiseParam('colorNoise')}
              >
                <span>Chroma</span>
              </button>
              {aiDenoiseBusy && onCancelAiDenoise ? (
                <button
                  type="button"
                  className="lr-m-sub-chip"
                  onClick={onCancelAiDenoise}
                >
                  <X size={12} />
                  <span>Cancel</span>
                </button>
              ) : (
                aiDenoise.enabled && (
                  <>
                    <button
                      type="button"
                      className="lr-m-sub-chip"
                      disabled={aiDenoiseBusy}
                      onClick={onResetAiDenoise}
                    >
                      <RotateCcw size={12} />
                      <span>Reset</span>
                    </button>
                    <button
                      type="button"
                      className="lr-m-sub-chip active"
                      disabled={aiDenoiseBusy}
                      onClick={onApplyAiDenoise}
                    >
                      <Check size={12} />
                      <span>Apply</span>
                    </button>
                  </>
                )
              )}
            </div>
          </section>
        );
      }

      if (effectsMode === 'colorize' && onToggleColorize) {
        return (
          <section
            className="lr-m-context-strip"
            data-testid="mobile-context-strip"
            data-category="effects"
            aria-label="Colorize"
          >
            <div
              className="lr-m-status-note lr-m-status-wrap"
              role="status"
              aria-live="polite"
              data-testid="mobile-colorize-status"
              style={{
                display: colorizeStatus ? 'block' : 'none',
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
            <MobilePhotoSlider
              id="photo-mobile-slider-colorize-strength"
              label="Color Strength"
              value={colorize.intensity}
              min={0}
              max={100}
              defaultValue={DEFAULT_COLORIZE.intensity}
              disabled={!targetImageLayer || colorizeBusy}
              onChange={(v) => onUpdateColorize?.({ intensity: v })}
            />
            <div className="lr-m-chip-scroll">
              <button
                type="button"
                className="lr-m-sub-chip"
                onClick={() => setEffectsMode('standard')}
              >
                ← Back
              </button>
              {colorizeBusy && onCancelColorize ? (
                <button type="button" className="lr-m-sub-chip" onClick={onCancelColorize}>
                  <X size={12} />
                  <span>Cancel</span>
                </button>
              ) : !colorize.enabled ? (
                <button
                  type="button"
                  className="lr-m-sub-chip active"
                  disabled={!targetImageLayer}
                  onClick={() => onToggleColorize(true)}
                >
                  <span>Colorize</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="lr-m-sub-chip"
                    disabled={colorizeBusy}
                    onClick={onResetColorize}
                  >
                    <RotateCcw size={12} />
                    <span>Reset</span>
                  </button>
                  <button
                    type="button"
                    className="lr-m-sub-chip active"
                    disabled={colorizeBusy}
                    onClick={onApplyColorize}
                  >
                    <Check size={12} />
                    <span>Apply</span>
                  </button>
                </>
              )}
            </div>
          </section>
        );
      }

      if (effectsMode === 'scratch-repair' && onToggleScratchRepair) {
        return (
          <section
            className="lr-m-context-strip"
            data-testid="mobile-context-strip"
            data-category="effects"
            aria-label="Auto Scratch Repair"
          >
            <div
              className="lr-m-status-note lr-m-status-wrap"
              role="status"
              aria-live="polite"
              data-testid="mobile-scratch-status"
              style={{
                display: scratchRepairStatus ? 'block' : 'none',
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
            <MobilePhotoSlider
              id="photo-mobile-slider-scratch-sensitivity"
              label="Mask Sensitivity"
              value={scratchRepair.sensitivity}
              min={0}
              max={100}
              defaultValue={DEFAULT_SCRATCH_REPAIR.sensitivity}
              disabled={!targetImageLayer || scratchRepairBusy}
              onChange={(v) => onUpdateScratchRepair?.({ sensitivity: v })}
            />
            <div className="lr-m-chip-scroll">
              <button
                type="button"
                className="lr-m-sub-chip"
                onClick={() => setEffectsMode('standard')}
              >
                ← Back
              </button>
              <button
                type="button"
                className={`lr-m-sub-chip is-toggle ${scratchRepair.showMask ? 'active' : ''}`}
                disabled={scratchRepairBusy || scratchRepair.coveragePct === 0}
                onClick={() => onUpdateScratchRepair?.({ showMask: !scratchRepair.showMask })}
              >
                <span>Show Mask Preview</span>
              </button>
              {scratchRepairBusy && onCancelScratchRepair ? (
                <button type="button" className="lr-m-sub-chip" onClick={onCancelScratchRepair}>
                  <X size={12} />
                  <span>Cancel</span>
                </button>
              ) : !scratchRepair.enabled ? (
                <button
                  type="button"
                  className="lr-m-sub-chip active"
                  disabled={!targetImageLayer}
                  onClick={() => onToggleScratchRepair(true)}
                >
                  <span>Repair Scratches</span>
                </button>
              ) : (
                <>
                  <button
                    type="button"
                    className="lr-m-sub-chip"
                    disabled={scratchRepairBusy}
                    onClick={onResetScratchRepair}
                  >
                    <RotateCcw size={12} />
                    <span>Reset</span>
                  </button>
                  <button
                    type="button"
                    className="lr-m-sub-chip active"
                    disabled={scratchRepairBusy || scratchRepair.coveragePct === 0}
                    onClick={onApplyScratchRepair}
                  >
                    <Check size={12} />
                    <span>Apply</span>
                  </button>
                </>
              )}
            </div>
          </section>
        );
      }

      if (effectsMode === 'auto-restore' && onRunAutoRestore) {
        const hasStageSelected =
          autoRestore.enableScratchRepair ||
          autoRestore.enableFaceRestore ||
          autoRestore.enableUpscale2x ||
          autoRestore.enableColorize;
        return (
          <section
            className="lr-m-context-strip"
            data-testid="mobile-context-strip"
            data-category="effects"
            aria-label="Auto-Restore"
          >
            <div
              className="lr-m-status-note lr-m-status-wrap"
              role="status"
              aria-live="polite"
              data-testid="mobile-auto-restore-status"
              style={{
                display: autoRestoreStatus ? 'block' : 'none',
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
            <div className="lr-m-chip-scroll">
              <button
                type="button"
                className="lr-m-sub-chip"
                onClick={() => setEffectsMode('standard')}
              >
                ← Back
              </button>
              <button
                type="button"
                className={`lr-m-sub-chip is-toggle ${autoRestore.enableScratchRepair ? 'active' : ''}`}
                disabled={autoRestoreBusy}
                onClick={() =>
                  onUpdateAutoRestore?.({ enableScratchRepair: !autoRestore.enableScratchRepair })
                }
              >
                <span>Fix Scratches</span>
              </button>
              <button
                type="button"
                className={`lr-m-sub-chip is-toggle ${autoRestore.enableFaceRestore ? 'active' : ''}`}
                disabled={autoRestoreBusy}
                onClick={() =>
                  onUpdateAutoRestore?.({ enableFaceRestore: !autoRestore.enableFaceRestore })
                }
              >
                <span>Restore Faces (GFPGAN)</span>
              </button>
              <button
                type="button"
                className={`lr-m-sub-chip is-toggle ${autoRestore.enableUpscale2x ? 'active' : ''}`}
                disabled={autoRestoreBusy}
                onClick={() =>
                  onUpdateAutoRestore?.({ enableUpscale2x: !autoRestore.enableUpscale2x })
                }
              >
                <span>Upscale 2× (SPAN)</span>
              </button>
              <button
                type="button"
                className={`lr-m-sub-chip is-toggle ${autoRestore.enableColorize ? 'active' : ''}`}
                disabled={autoRestoreBusy}
                onClick={() =>
                  onUpdateAutoRestore?.({ enableColorize: !autoRestore.enableColorize })
                }
              >
                <span>Colorize (DDColor)</span>
              </button>
              {autoRestoreBusy && onCancelAutoRestore ? (
                <button type="button" className="lr-m-sub-chip" onClick={onCancelAutoRestore}>
                  <X size={12} />
                  <span>Cancel</span>
                </button>
              ) : (
                <button
                  type="button"
                  className="lr-m-sub-chip active"
                  disabled={!targetImageLayer || !hasStageSelected || autoRestoreBusy}
                  onClick={onRunAutoRestore}
                >
                  <Sparkles size={12} />
                  <span>Auto-Restore</span>
                </button>
              )}
            </div>
          </section>
        );
      }

      const activeList = effectsMode === 'creative' ? CREATIVE_PARAMS : EFFECTS_PARAMS;
      const activeKey = effectsMode === 'creative' ? creativeSub : effectsSub;
      return (
        <section
          className="lr-m-context-strip"
          data-testid="mobile-context-strip"
          data-category="effects"
          aria-label="Effects Adjustments"
        >
          {renderAdjustmentSlider(activeList, activeKey)}
          <div className="lr-m-chip-scroll">
            {onToggleLensBlur && (
              <button
                id="photo-mobile-sub-lens-blur"
                type="button"
                className={`lr-m-sub-chip is-toggle ${lensBlur.enabled ? 'active' : ''}`}
                onClick={() => {
                  setEffectsMode('lens-blur');
                  if (!lensBlur.enabled && targetImageLayer) {
                    onToggleLensBlur(true);
                  }
                }}
              >
                <Sparkles size={12} />
                <span>Lens Blur</span>
                {lensBlur.enabled && <i className="lr-m-chip-dot" aria-hidden="true" />}
              </button>
            )}
            {onToggleDepthRelight && (
              <button
                id="photo-mobile-sub-relight"
                type="button"
                className={`lr-m-sub-chip is-toggle ${depthRelight.enabled ? 'active' : ''}`}
                onClick={() => {
                  setEffectsMode('relight');
                  if (!depthRelight.enabled && targetImageLayer) {
                    onToggleDepthRelight(true);
                  }
                }}
              >
                <Sun size={12} />
                <span>3D Relight</span>
                {depthRelight.enabled && <i className="lr-m-chip-dot" aria-hidden="true" />}
              </button>
            )}
            {onToggleFaceRestore && (
              <button
                id="photo-mobile-sub-face-restore"
                type="button"
                className={`lr-m-sub-chip is-toggle ${faceRestore.enabled ? 'active' : ''}`}
                onClick={() => {
                  setEffectsMode('face-restore');
                  if (!faceRestore.enabled && targetImageLayer) {
                    onToggleFaceRestore(true);
                  }
                }}
              >
                <Sparkles size={12} />
                <span>Face</span>
                {faceRestore.enabled && <i className="lr-m-chip-dot" aria-hidden="true" />}
              </button>
            )}
            {onToggleAiDenoise && (
              <button
                id="photo-mobile-sub-denoise"
                type="button"
                className={`lr-m-sub-chip is-toggle ${aiDenoise.enabled ? 'active' : ''}`}
                onClick={() => {
                  setEffectsMode('denoise');
                  if (!aiDenoise.enabled && targetImageLayer) {
                    onToggleAiDenoise(true);
                  }
                }}
              >
                <Sparkles size={12} />
                <span>Denoise</span>
                {aiDenoise.enabled && <i className="lr-m-chip-dot" aria-hidden="true" />}
              </button>
            )}
            <button
              id="photo-mobile-sub-creative-toggle"
              type="button"
              className={`lr-m-sub-chip is-toggle ${effectsMode === 'creative' ? 'active' : ''}`}
              onClick={() => setEffectsMode((m) => (m === 'standard' ? 'creative' : 'standard'))}
            >
              {effectsMode === 'creative' ? '← Basic' : 'Creative'}
            </button>
            {activeList.map((p) => {
              const val = (adj[p.key] as number | undefined) ?? (p.defaultVal ?? 0);
              const mod = Math.abs(val - (p.defaultVal ?? 0)) > 0.01;
              return (
                <button
                  key={p.key}
                  id={`photo-mobile-sub-${p.key}`}
                  type="button"
                  className={`lr-m-sub-chip ${activeKey === p.key ? 'active' : ''}`}
                  onClick={() => {
                    if (effectsMode === 'creative') setCreativeSub(p.key);
                    else setEffectsSub(p.key);
                  }}
                >
                  <span>{p.label}</span>
                  {mod && <i className="lr-m-chip-dot" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        </section>
      );
    }

    if (activeCategory === 'detail') {
      return (
        <section
          className="lr-m-context-strip"
          data-testid="mobile-context-strip"
          data-category="detail"
          aria-label="Detail Adjustments"
        >
          <div
            className="lr-m-status-row"
            role="status"
            aria-live="polite"
            style={{
              minHeight: 18,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '0 14px',
              fontSize: 11,
              color: '#93c5fd',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
            }}
          >
            {upscaleStatus ?? ''}
          </div>
          {renderAdjustmentSlider(DETAIL_PARAMS, detailSub)}
          <div className="lr-m-chip-scroll">
            {onRunUpscale && (
              <>
                <button
                  type="button"
                  className={`lr-m-sub-chip is-toggle ${upscaleScale === 2 ? 'active' : ''}`}
                  disabled={upscaleBusy}
                  onClick={() => onChangeUpscaleScale?.(2)}
                >
                  2×
                </button>
                <button
                  type="button"
                  className={`lr-m-sub-chip is-toggle ${upscaleScale === 4 ? 'active' : ''}`}
                  disabled={upscaleBusy}
                  onClick={() => onChangeUpscaleScale?.(4)}
                >
                  4×
                </button>
                {upscaleBusy ? (
                  <button
                    type="button"
                    className="lr-m-sub-chip"
                    onClick={onCancelUpscale}
                  >
                    <X size={12} />
                    <span>Cancel</span>
                  </button>
                ) : (
                  <button
                    id="photo-mobile-upscale-run"
                    type="button"
                    className="lr-m-sub-chip active"
                    disabled={!targetImageLayer}
                    onClick={() => onRunUpscale(upscaleScale)}
                  >
                    <Sparkles size={12} />
                    <span>Upscale {upscaleScale}×</span>
                  </button>
                )}
              </>
            )}
            {DETAIL_PARAMS.map((p) => {
              const val = (adj[p.key] as number | undefined) ?? (p.defaultVal ?? 0);
              const mod = Math.abs(val - (p.defaultVal ?? 0)) > 0.01;
              return (
                <button
                  key={p.key}
                  id={`photo-mobile-sub-${p.key}`}
                  type="button"
                  className={`lr-m-sub-chip ${detailSub === p.key ? 'active' : ''}`}
                  onClick={() => setDetailSub(p.key)}
                >
                  <span>{p.label}</span>
                  {mod && <i className="lr-m-chip-dot" aria-hidden="true" />}
                </button>
              );
            })}
          </div>
        </section>
      );
    }

    if (activeCategory === 'optics') {
      return (
        <section
          className="lr-m-context-strip"
          data-testid="mobile-context-strip"
          data-category="optics"
          aria-label="Optics Adjustments"
        >
          {opticsSub === 'chromaticAberration' && (
            <MobilePhotoSlider
              id="photo-mobile-slider-chromaticAberration"
              label="Chromatic Aberration"
              value={adj.chromaticAberration ?? 0}
              min={0}
              max={100}
              step={1}
              defaultValue={0}
              disabled={effectiveBefore || !targetImageLayer}
              onBeginEdit={onBeginEdit}
              onChange={(v) => onChangeAdjustment('chromaticAberration', v)}
              onCommitEdit={onCommitEdit}
            />
          )}
          {(opticsSub === 'lens' || opticsSub === 'vignette') && (
            <MobilePhotoSlider
              id="photo-mobile-slider-lens-vignette"
              label="Lens Vignette"
              value={adj.vignette ?? 0}
              min={-100}
              max={100}
              step={1}
              defaultValue={0}
              disabled={effectiveBefore || !targetImageLayer}
              onBeginEdit={onBeginEdit}
              onChange={(v) => onChangeAdjustment('vignette', v)}
              onCommitEdit={onCommitEdit}
            />
          )}
          {opticsSub === 'skewX' && (
            <MobilePhotoSlider
              id="photo-mobile-slider-skewX"
              label="Horizontal Tilt"
              value={targetImageLayer?.skewX ?? 0}
              min={-35}
              max={35}
              step={1}
              defaultValue={0}
              formatValue={(v) => `${v > 0 ? '+' : ''}${Math.round(v)}°`}
              onBeginEdit={onBeginEdit}
              onChange={(v) => onUpdateSkew(v, targetImageLayer?.skewY ?? 0)}
              onCommitEdit={onCommitEdit}
            />
          )}
          {opticsSub === 'skewY' && (
            <MobilePhotoSlider
              id="photo-mobile-slider-skewY"
              label="Vertical Tilt"
              value={targetImageLayer?.skewY ?? 0}
              min={-35}
              max={35}
              step={1}
              defaultValue={0}
              formatValue={(v) => `${v > 0 ? '+' : ''}${Math.round(v)}°`}
              onBeginEdit={onBeginEdit}
              onChange={(v) => onUpdateSkew(targetImageLayer?.skewX ?? 0, v)}
              onCommitEdit={onCommitEdit}
            />
          )}
          <div className="lr-m-chip-scroll">
            <button
              id="photo-mobile-sub-ca"
              type="button"
              className={`lr-m-sub-chip ${opticsSub === 'chromaticAberration' ? 'active' : ''}`}
              onClick={() => setOpticsSub('chromaticAberration')}
            >
              <span>Chromatic</span>
              {(adj.chromaticAberration ?? 0) > 0 && <i className="lr-m-chip-dot" aria-hidden="true" />}
            </button>
            <button
              id="photo-mobile-sub-lens-correct"
              type="button"
              className={`lr-m-sub-chip is-toggle ${lensCorrectionOn ? 'active' : ''}`}
              onClick={() => {
                setOpticsSub('lens');
                onBeginEdit();
                onPatchAdjustments(
                  lensCorrectionOn
                    ? { vignette: 0 }
                    : { vignette: -18, chromaticAberration: 0 },
                );
                onCommitEdit();
              }}
            >
              Lens Correction
            </button>
            <button
              type="button"
              className={`lr-m-sub-chip ${opticsSub === 'skewX' ? 'active' : ''}`}
              onClick={() => setOpticsSub('skewX')}
            >
              <span>Tilt H</span>
              {Math.abs(targetImageLayer?.skewX ?? 0) > 0 && <i className="lr-m-chip-dot" aria-hidden="true" />}
            </button>
            <button
              type="button"
              className={`lr-m-sub-chip ${opticsSub === 'skewY' ? 'active' : ''}`}
              onClick={() => setOpticsSub('skewY')}
            >
              <span>Tilt V</span>
              {Math.abs(targetImageLayer?.skewY ?? 0) > 0 && <i className="lr-m-chip-dot" aria-hidden="true" />}
            </button>
          </div>
        </section>
      );
    }

    if (activeCategory === 'retouch') {
      return (
        <section
          className="lr-m-context-strip"
          data-testid="mobile-context-strip"
          data-category="retouch"
          aria-label="Retouch Tools"
        >
          {retouchSub === 'skin' ? (
            <MobilePhotoSlider
              id={`photo-mobile-slider-skin-${skinParam}`}
              label={skinParam === 'amount' ? 'Smooth Skin' : 'Skin Texture'}
              value={skinParam === 'amount' ? skinSmooth.amount : skinSmooth.texture}
              min={0}
              max={100}
              step={1}
              defaultValue={skinParam === 'amount' ? 55 : 45}
              disabled={!targetImageLayer}
              formatValue={(v) => `${Math.round(v)}%`}
              onBeginEdit={onBeginEdit}
              onChange={(v) =>
                onUpdateSkinSmooth(
                  skinParam === 'amount' ? { enabled: true, amount: v } : { enabled: true, texture: v },
                  false,
                )
              }
              onCommitEdit={onCommitEdit}
            />
          ) : retouchSub === 'heal' && objectRemovalMode === 'click' ? (
            <div
              className="lr-m-status-row"
              role="status"
              aria-live="polite"
              style={{
                minHeight: 24,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: '2px 14px',
                fontSize: 11,
                color: objectRemovalStatus ? '#93c5fd' : '#cbd5e1',
                whiteSpace: 'nowrap',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
              }}
            >
              <span>
                {objectRemovalStatus ||
                  (hasSmartSelectMask
                    ? 'Tap again to refine or tap Remove'
                    : 'Tap an object or person to select')}
              </span>
            </div>
          ) : (
            <>
              <MobilePhotoSlider
                id="photo-mobile-slider-brush-size"
                label="Brush Size"
                value={brushSettings.size}
                min={4}
                max={160}
                step={1}
                defaultValue={28}
                formatValue={(v) => `${Math.round(v)}px`}
                onChange={(v) => onUpdateBrushSettings({ size: v })}
              />
              {retouchSub === 'heal' && (
                <div
                  role="status"
                  aria-live="polite"
                  style={{
                    minHeight: 18,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: '0 14px',
                    fontSize: 11,
                    color: '#93c5fd',
                    whiteSpace: 'nowrap',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                  }}
                >
                  {objectRemovalStatus ?? ''}
                </div>
              )}
            </>
          )}

          <div className="lr-m-chip-scroll">
            <button
              id="photo-mobile-retouch-skin"
              type="button"
              className={`lr-m-sub-chip ${retouchSub === 'skin' ? 'active' : ''}`}
              onClick={() => {
                setRetouchSub('skin');
                if (!skinSmooth.enabled) {
                  onUpdateSkinSmooth({ enabled: true }, true);
                }
                onSelectTool(skinSmooth.brushMode ? 'skin-smooth-brush' : 'select');
              }}
            >
              <Sparkles size={12} />
              <span>Smooth Skin</span>
              {skinSmooth.enabled && <i className="lr-m-chip-dot" aria-hidden="true" />}
            </button>
            {retouchSub === 'skin' && (
              <>
                <button
                  type="button"
                  className={`lr-m-sub-chip is-toggle ${skinSmooth.enabled ? 'active' : ''}`}
                  onClick={() => {
                    const next = !skinSmooth.enabled;
                    onUpdateSkinSmooth({ enabled: next }, true);
                    if (!next && activeTool === 'skin-smooth-brush') onSelectTool('select');
                  }}
                >
                  {skinSmooth.enabled ? 'On' : 'Off'}
                </button>
                <button
                  type="button"
                  className={`lr-m-sub-chip ${skinParam === 'amount' ? 'active' : ''}`}
                  onClick={() => setSkinParam('amount')}
                >
                  Amount
                </button>
                <button
                  type="button"
                  className={`lr-m-sub-chip ${skinParam === 'texture' ? 'active' : ''}`}
                  onClick={() => setSkinParam('texture')}
                >
                  Texture
                </button>
                <button
                  type="button"
                  className={`lr-m-sub-chip is-toggle ${skinSmooth.brushMode ? 'active' : ''}`}
                  onClick={() => {
                    const nextBrush = !skinSmooth.brushMode;
                    onUpdateSkinSmooth({ enabled: true, brushMode: nextBrush }, true);
                    onSelectTool(nextBrush ? 'skin-smooth-brush' : 'select');
                  }}
                >
                  {skinSmooth.brushMode ? 'Brush' : 'Auto'}
                </button>
              </>
            )}
            <button
              id="photo-mobile-retouch-heal"
              type="button"
              className={`lr-m-sub-chip ${retouchSub === 'heal' ? 'active' : ''}`}
              onClick={() => {
                setRetouchSub('heal');
                onSelectTool('spot-heal');
              }}
            >
              <Wand2 size={12} />
              <span>Heal</span>
            </button>
            {retouchSub === 'heal' && onChangeObjectRemovalMode && (
              <>
                <button
                  type="button"
                  className={`lr-m-sub-chip is-toggle ${objectRemovalMode === 'brush' ? 'active' : ''}`}
                  onClick={() => {
                    onSelectTool('spot-heal');
                    onChangeObjectRemovalMode('brush');
                  }}
                >
                  <Brush size={12} />
                  <span>Brush</span>
                </button>
                <button
                  type="button"
                  className={`lr-m-sub-chip is-toggle ${objectRemovalMode === 'click' ? 'active' : ''}`}
                  onClick={() => {
                    onSelectTool('spot-heal');
                    onChangeObjectRemovalMode('click');
                  }}
                >
                  <MousePointerClick size={12} />
                  <span>Click</span>
                </button>
                {onChangeObjectRemovalOp && (
                  <>
                    <button
                      type="button"
                      className={`lr-m-sub-chip is-toggle ${objectRemovalOp === 'add' ? 'active' : ''}`}
                      onClick={() => {
                        onSelectTool('spot-heal');
                        onChangeObjectRemovalOp('add');
                      }}
                    >
                      <span>+ Add</span>
                    </button>
                    <button
                      type="button"
                      className={`lr-m-sub-chip is-toggle ${objectRemovalOp === 'subtract' ? 'active' : ''}`}
                      onClick={() => {
                        onSelectTool('spot-heal');
                        onChangeObjectRemovalOp('subtract');
                      }}
                    >
                      <span>- Sub</span>
                    </button>
                  </>
                )}
                {hasSmartSelectMask && (
                  <>
                    <button
                      type="button"
                      className="lr-m-sub-chip active"
                      disabled={smartSelectBusy}
                      onClick={onConfirmSmartSelectRemoval}
                    >
                      <Check size={11} />
                      <span>Remove</span>
                    </button>
                    <button
                      type="button"
                      className="lr-m-sub-chip"
                      disabled={smartSelectBusy}
                      onClick={onClearSmartSelect}
                    >
                      <X size={11} />
                      <span>Clear</span>
                    </button>
                  </>
                )}
              </>
            )}
            <button
              id="photo-mobile-retouch-clone"
              type="button"
              className={`lr-m-sub-chip ${retouchSub === 'clone' ? 'active' : ''}`}
              onClick={() => {
                setRetouchSub('clone');
                onSelectTool('clone-stamp');
              }}
            >
              <Stamp size={12} />
              <span>Clone</span>
            </button>
            {retouchSub === 'clone' && (
              <button
                type="button"
                className={`lr-m-sub-chip is-toggle ${cloneSourcePickMode ? 'active' : ''}`}
                onClick={onRequestCloneSourcePick}
              >
                {cloneSourcePickMode ? 'Tap Photo…' : 'Set Source'}
              </button>
            )}
            <button
              type="button"
              className={`lr-m-sub-chip ${retouchSub === 'brush' ? 'active' : ''}`}
              onClick={() => {
                setRetouchSub('brush');
                onSelectTool('brush');
              }}
            >
              <Brush size={12} />
              <span>Brush</span>
            </button>
            <button
              type="button"
              className={`lr-m-sub-chip ${retouchSub === 'eraser' ? 'active' : ''}`}
              onClick={() => {
                setRetouchSub('eraser');
                onSelectTool('eraser');
              }}
            >
              <Eraser size={12} />
              <span>Eraser</span>
            </button>
          </div>
        </section>
      );
    }

    if (activeCategory === 'mask') {
      const cutoutMask = targetImageLayer?.mask ?? null;
      const skyCfg = skyLayer?.skyConfig ?? null;

      return (
        <section
          className="lr-m-context-strip lr-m-mask-strip"
          data-testid="mobile-context-strip"
          data-category="mask"
          aria-label="Masking Tools"
        >
          {/* Active Mask Slider */}
          {maskView === 'local' && activeMask && (
            <>
              {maskParam === 'feather' ? (
                <MobilePhotoSlider
                  id="photo-mobile-slider-mask-feather"
                  label="Feather"
                  value={activeMask.feather}
                  min={0}
                  max={100}
                  step={1}
                  defaultValue={50}
                  onBeginEdit={onBeginEdit}
                  onChange={(v) => onUpdateMask(activeMask.id, { feather: v }, false)}
                  onCommitEdit={onCommitEdit}
                />
              ) : maskParam === 'brushSize' ? (
                <MobilePhotoSlider
                  id="photo-mobile-slider-mask-brush"
                  label="Brush Size"
                  value={Math.round(maskBrushRadius * 100)}
                  min={2}
                  max={25}
                  step={1}
                  defaultValue={8}
                  formatValue={(v) => `${Math.round(v)}%`}
                  onChange={(v) => onChangeMaskBrushRadius(v / 100)}
                />
              ) : (
                (() => {
                  const spec =
                    MASK_ADJUST_PARAMS.find((p) => p.key === maskParam) ?? MASK_ADJUST_PARAMS[0];
                  const val = activeMask.adjustments[spec.key] ?? 0;
                  return (
                    <MobilePhotoSlider
                      id={`photo-mobile-slider-mask-${spec.key}`}
                      label={`${activeMask.name} ${spec.label}`}
                      value={val}
                      min={spec.min}
                      max={spec.max}
                      step={spec.step ?? 1}
                      defaultValue={0}
                      trackVariant={spec.trackVariant ?? 'default'}
                      onBeginEdit={onBeginEdit}
                      onChange={(v) => onUpdateMaskAdjustment(activeMask.id, spec.key, v)}
                      onCommitEdit={onCommitEdit}
                    />
                  );
                })()
              )}
              <div className="lr-m-chip-scroll">
                {MASK_ADJUST_PARAMS.map((p) => {
                  const v = activeMask.adjustments[p.key] ?? 0;
                  return (
                    <button
                      key={p.key}
                      type="button"
                      className={`lr-m-sub-chip ${maskParam === p.key ? 'active' : ''}`}
                      onClick={() => setMaskParam(p.key)}
                    >
                      <span>{p.label}</span>
                      {Math.abs(v) > 0.01 && <i className="lr-m-chip-dot" aria-hidden="true" />}
                    </button>
                  );
                })}
                {(activeMask.kind === 'linear' || activeMask.kind === 'radial') && (
                  <button
                    type="button"
                    className={`lr-m-sub-chip ${maskParam === 'feather' ? 'active' : ''}`}
                    onClick={() => setMaskParam('feather')}
                  >
                    Feather
                  </button>
                )}
                {activeMask.kind === 'brush' && (
                  <button
                    type="button"
                    className={`lr-m-sub-chip ${maskParam === 'brushSize' ? 'active' : ''}`}
                    onClick={() => setMaskParam('brushSize')}
                  >
                    Size
                  </button>
                )}
              </div>
            </>
          )}

          {maskView === 'sky' && skyCfg && (
            <>
              <MobilePhotoSlider
                id={`photo-mobile-slider-sky-${skyParam}`}
                label={skyParam === 'fadeEdge' ? 'Fade Edge' : skyParam === 'foregroundLighting' ? 'Match Light' : skyParam}
                value={skyCfg[skyParam]}
                min={skyParam === 'brightness' || skyParam === 'temperature' ? -100 : 0}
                max={100}
                step={1}
                defaultValue={skyParam === 'fadeEdge' ? 18 : skyParam === 'foregroundLighting' ? 42 : 0}
                onBeginEdit={onBeginEdit}
                onChange={(v) => onUpdateSkyConfig({ [skyParam]: v }, false)}
                onCommitEdit={onCommitEdit}
              />
              <div className="lr-m-chip-scroll">
                {SKY_PRESETS.map((sp) => (
                  <button
                    key={sp.id}
                    type="button"
                    className={`lr-m-sub-chip ${skyCfg.presetId === sp.id ? 'active' : ''}`}
                    onClick={() => onSelectSkyPreset(sp)}
                  >
                    <span
                      className="lr-m-sky-dot"
                      style={{ background: sp.swatchGradient }}
                    />
                    <span>{sp.name}</span>
                  </button>
                ))}
                <span className="lr-m-sub-sep" />
                {(
                  [
                    ['brightness', 'Bright'],
                    ['temperature', 'Temp'],
                    ['fadeEdge', 'Fade'],
                    ['foregroundLighting', 'Relight'],
                  ] as const
                ).map(([k, lbl]) => (
                  <button
                    key={k}
                    type="button"
                    className={`lr-m-sub-chip ${skyParam === k ? 'active' : ''}`}
                    onClick={() => setSkyParam(k)}
                  >
                    {lbl}
                  </button>
                ))}
                <button
                  type="button"
                  className="lr-m-sub-chip danger"
                  onClick={() => {
                    onRemoveSkyLayer();
                    setMaskView('local');
                  }}
                >
                  <Trash2 size={11} /> Remove
                </button>
              </div>
            </>
          )}

          {maskView === 'bg' && targetImageLayer && cutoutMask?.maskDataUrl && (
            <>
              <MobilePhotoSlider
                id={`photo-mobile-slider-bg-${bgParam}`}
                label={bgParam === 'edgeShift' ? 'Edge Shift' : bgParam === 'decontaminate' ? 'Defringe' : 'Feather'}
                value={
                  bgParam === 'feather'
                    ? (cutoutMask.feather ?? 0)
                    : bgParam === 'edgeShift'
                      ? (cutoutMask.edgeShift ?? 0)
                      : (cutoutMask.decontaminate ?? 0)
                }
                min={bgParam === 'edgeShift' ? -20 : 0}
                max={bgParam === 'feather' ? 30 : bgParam === 'edgeShift' ? 20 : 100}
                step={bgParam === 'feather' ? 0.5 : 1}
                defaultValue={0}
                onBeginEdit={onBeginEdit}
                onChange={(v) => onUpdateLayerMask(targetImageLayer.id, { [bgParam]: v }, false)}
                onCommitEdit={onCommitEdit}
              />
              <div className="lr-m-chip-scroll">
                <button
                  type="button"
                  className={`lr-m-sub-chip ${bgParam === 'feather' ? 'active' : ''}`}
                  onClick={() => setBgParam('feather')}
                >
                  Feather
                </button>
                <button
                  type="button"
                  className={`lr-m-sub-chip ${bgParam === 'edgeShift' ? 'active' : ''}`}
                  onClick={() => setBgParam('edgeShift')}
                >
                  Edge Shift
                </button>
                <button
                  type="button"
                  className={`lr-m-sub-chip ${bgParam === 'decontaminate' ? 'active' : ''}`}
                  onClick={() => setBgParam('decontaminate')}
                >
                  Defringe
                </button>
                <span className="lr-m-sub-sep" />
                <button
                  type="button"
                  className="lr-m-sub-chip"
                  onClick={() => onReplaceBackdrop('transparent')}
                >
                  Clear BG
                </button>
                {BACKDROP_SOLID_PRESETS.map((solid) => (
                  <button
                    key={solid.id}
                    type="button"
                    className="lr-m-sub-chip"
                    onClick={() => onReplaceBackdrop('solid', { color: solid.color })}
                  >
                    <span
                      className="lr-m-sky-dot"
                      style={{ background: solid.color }}
                    />
                    <span>{solid.name.split(' ')[0]}</span>
                  </button>
                ))}
                {BACKDROP_GRADIENT_PRESETS.map((grad) => (
                  <button
                    key={grad.id}
                    type="button"
                    className="lr-m-sub-chip"
                    onClick={() =>
                      onReplaceBackdrop('gradient', {
                        color1: grad.color1,
                        color2: grad.color2,
                      })
                    }
                  >
                    <span
                      className="lr-m-sky-dot"
                      style={{ background: grad.css }}
                    />
                    <span>{grad.name.split(' ')[0]}</span>
                  </button>
                ))}
                {BACKDROP_SCENIC_PRESETS.map((scenic) => (
                  <button
                    key={scenic.id}
                    type="button"
                    className="lr-m-sub-chip"
                    onClick={() =>
                      onReplaceBackdrop('stock', {
                        stockUrl: scenic.url,
                        stockTitle: scenic.name,
                      })
                    }
                  >
                    <span
                      className="lr-m-sky-dot"
                      style={{ background: scenic.previewCss }}
                    />
                    <span>{scenic.name.split(' ')[0]}</span>
                  </button>
                ))}
                <button
                  type="button"
                  className="lr-m-sub-chip danger"
                  onClick={() => {
                    onRemoveLayerMask(targetImageLayer.id);
                    setMaskView('local');
                  }}
                >
                  <Trash2 size={11} /> Restore
                </button>
              </div>
            </>
          )}

          {/* Nested Masks Under Parent Layer + Quick-Add Row */}
          <div className="lr-m-mask-nested-bar" data-testid="mobile-mask-nested-bar">
            {targetImageLayer && (localMasks.length > 0 || cutoutMask?.maskDataUrl || skyLayer) && (
              <div className="lr-m-chip-scroll lr-m-nested-layer-row">
                <span className="lr-m-parent-layer-pill" title={`Parent layer: ${targetImageLayer.name}`}>
                  <Layers size={11} />
                  <span>{targetImageLayer.name}</span>
                </span>
                {cutoutMask?.maskDataUrl && (
                  <button
                    type="button"
                    className={`lr-m-nested-mask-pill ${maskView === 'bg' ? 'active' : ''}`}
                    onClick={() => setMaskView('bg')}
                  >
                    <Scissors size={11} />
                    <span>AI Cutout</span>
                  </button>
                )}
                {skyLayer && (
                  <button
                    type="button"
                    className={`lr-m-nested-mask-pill ${maskView === 'sky' ? 'active' : ''}`}
                    onClick={() => setMaskView('sky')}
                  >
                    <CloudSun size={11} />
                    <span>Sky Layer</span>
                  </button>
                )}
                {localMasks.map((m) => {
                  const isSel = maskView === 'local' && activeMask?.id === m.id;
                  return (
                    <div key={m.id} className={`lr-m-nested-mask-pill ${isSel ? 'active' : ''}`}>
                      <button
                        type="button"
                        className="lr-m-nested-mask-select"
                        onClick={() => {
                          setMaskView('local');
                          onSelectMask(m.id);
                        }}
                      >
                        <span>↳ {m.name}</span>
                      </button>
                      <button
                        type="button"
                        className="lr-m-nested-mask-act"
                        aria-label={m.visible ? `Hide ${m.name}` : `Show ${m.name}`}
                        onClick={() => onUpdateMask(m.id, { visible: !m.visible }, true)}
                      >
                        {m.visible ? <Eye size={11} /> : <EyeOff size={11} />}
                      </button>
                      <button
                        type="button"
                        className="lr-m-nested-mask-act danger"
                        aria-label={`Delete ${m.name}`}
                        onClick={() => onDeleteMask(m.id)}
                      >
                        <X size={11} />
                      </button>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="lr-m-chip-scroll">
              <button
                id="photo-mobile-mask-subject"
                type="button"
                className="lr-m-sub-chip"
                onClick={() => {
                  setMaskView('local');
                  onCreateMask('subject');
                }}
              >
                <User size={12} />
                <span>Subject</span>
              </button>
              <button
                id="photo-mobile-mask-sky"
                type="button"
                className={`lr-m-sub-chip ${maskView === 'sky' && skyLayer ? 'active' : ''}`}
                disabled={Boolean(skyReplaceStatus)}
                onClick={() => {
                  setMaskView('sky');
                  if (!skyLayer) onReplaceSky();
                }}
              >
                <CloudSun size={12} />
                <span>{skyReplaceStatus ? 'Sky…' : 'Sky Replace'}</span>
              </button>
              <button
                id="photo-mobile-mask-bg"
                type="button"
                className={`lr-m-sub-chip ${maskView === 'bg' && cutoutMask?.maskDataUrl ? 'active' : ''}`}
                disabled={Boolean(bgRemovalStatus)}
                onClick={() => {
                  setMaskView('bg');
                  if (!cutoutMask?.maskDataUrl) onRemoveBackground();
                }}
              >
                <Scissors size={12} />
                <span>{bgRemovalStatus ? 'AI…' : 'Remove BG'}</span>
              </button>
              <button
                id="photo-mobile-mask-linear"
                type="button"
                className="lr-m-sub-chip"
                onClick={() => {
                  setMaskView('local');
                  onCreateMask('linear');
                }}
              >
                <AlignJustify size={12} />
                <span>Linear</span>
              </button>
              <button
                id="photo-mobile-mask-radial"
                type="button"
                className="lr-m-sub-chip"
                onClick={() => {
                  setMaskView('local');
                  onCreateMask('radial');
                }}
              >
                <Circle size={12} />
                <span>Radial</span>
              </button>
              <button
                id="photo-mobile-mask-brush"
                type="button"
                className="lr-m-sub-chip"
                onClick={() => {
                  setMaskView('local');
                  onCreateMask('brush');
                }}
              >
                <Brush size={12} />
                <span>Brush</span>
              </button>
              {(
                [
                  ['object', 'Object'],
                  ['face', 'Face'],
                  ['eyes', 'Eyes'],
                  ['skin-body', 'Skin / Body'],
                  ['hair', 'Hair'],
                  ['clothes', 'Clothes'],
                ] as const
              ).map(([kind, label]) => (
                <button
                  key={kind}
                  id={`photo-mobile-mask-${kind}`}
                  type="button"
                  className="lr-m-sub-chip"
                  onClick={() => {
                    setMaskView('local');
                    onCreateMask(kind);
                  }}
                >
                  <Sparkles size={11} />
                  <span>{label}</span>
                </button>
              ))}
              {activeMask && (
                <>
                  <button
                    type="button"
                    className={`lr-m-sub-chip is-toggle ${activeMask.inverted ? 'active' : ''}`}
                    onClick={() =>
                      onUpdateMask(activeMask.id, { inverted: !activeMask.inverted }, true)
                    }
                  >
                    Invert
                  </button>
                  <button
                    type="button"
                    className={`lr-m-sub-icon-chip ${showMaskOverlay ? 'active' : ''}`}
                    onClick={onToggleMaskOverlay}
                    aria-label="Toggle mask overlay"
                    title="Toggle red mask overlay"
                  >
                    {showMaskOverlay ? <Eye size={13} /> : <EyeOff size={13} />}
                  </button>
                </>
              )}
            </div>
          </div>
        </section>
      );
    }

    if (activeCategory === 'ai') {
      return (
        <section
          className="lr-m-context-strip lr-m-ai-strip"
          data-testid="mobile-ai-enhance-strip"
          data-category="ai"
          aria-label="AI and Enhance Tools"
        >
          <div className="lr-m-ai-groups">
            <div className="lr-m-ai-group">
              <span className="lr-m-ai-group-label">Enhance &amp; Restore</span>
              <div className="lr-m-chip-row">
                {onRunUpscale && (
                  <button
                    type="button"
                    className={`lr-m-chip ${upscaleBusy ? 'active' : ''}`}
                    disabled={!targetImageLayer || upscaleBusy}
                    onClick={() => onRunUpscale(upscaleScale)}
                    data-testid="mobile-ai-upscale-btn"
                  >
                    <Sparkles size={13} />
                    <span>{upscaleBusy ? 'Upscaling…' : `Upscale ${upscaleScale}×`}</span>
                  </button>
                )}
                {onToggleAiDenoise && (
                  <button
                    type="button"
                    className={`lr-m-chip ${aiDenoise.enabled ? 'active' : ''}`}
                    disabled={!targetImageLayer}
                    onClick={() => {
                      setEffectsMode('denoise');
                      onChangeActiveCategory('effects');
                      if (!aiDenoise.enabled) onToggleAiDenoise(true);
                    }}
                    data-testid="mobile-ai-denoise-btn"
                  >
                    <span>AI Denoise</span>
                  </button>
                )}
                {onToggleFaceRestore && (
                  <button
                    type="button"
                    className={`lr-m-chip ${faceRestore.enabled ? 'active' : ''}`}
                    disabled={!targetImageLayer}
                    onClick={() => {
                      setEffectsMode('face-restore');
                      onChangeActiveCategory('effects');
                      if (!faceRestore.enabled) onToggleFaceRestore(true);
                    }}
                    data-testid="mobile-ai-face-btn"
                  >
                    <span>Face Recovery</span>
                  </button>
                )}
                {onToggleColorize && (
                  <button
                    type="button"
                    className={`lr-m-chip ${colorize.enabled ? 'active' : ''}`}
                    disabled={!targetImageLayer}
                    onClick={() => {
                      setEffectsMode('colorize');
                      onChangeActiveCategory('effects');
                    }}
                    data-testid="mobile-ai-colorize-btn"
                  >
                    <span>Colorize</span>
                  </button>
                )}
                {onToggleScratchRepair && (
                  <button
                    type="button"
                    className={`lr-m-chip ${scratchRepair.enabled ? 'active' : ''}`}
                    disabled={!targetImageLayer}
                    onClick={() => {
                      setEffectsMode('scratch-repair');
                      onChangeActiveCategory('effects');
                    }}
                    data-testid="mobile-ai-scratch-btn"
                  >
                    <span>Repair Scratches</span>
                  </button>
                )}
                {onRunAutoRestore && (
                  <button
                    type="button"
                    className={`lr-m-chip ${autoRestoreBusy ? 'active' : ''}`}
                    disabled={!targetImageLayer}
                    onClick={() => {
                      setEffectsMode('auto-restore');
                      onChangeActiveCategory('effects');
                    }}
                    data-testid="mobile-ai-auto-restore-btn"
                  >
                    <span>{autoRestoreBusy ? 'Restoring…' : 'Auto-Restore'}</span>
                  </button>
                )}
                {onRunAutopilot && (
                  <button
                    type="button"
                    className={`lr-m-chip ${autopilotReport ? 'active' : ''}`}
                    disabled={!targetImageLayer || autopilotBusy}
                    onClick={onRunAutopilot}
                    data-testid="mobile-ai-autopilot-btn"
                  >
                    <span>{autopilotBusy ? 'Scanning…' : 'Autopilot'}</span>
                  </button>
                )}
              </div>
              {autoRestoreStatus && (
                <div
                  className="lr-m-status-note lr-m-status-wrap"
                  role="status"
                  aria-live="polite"
                  data-testid="mobile-auto-restore-status"
                >
                  {autoRestoreStatus}
                </div>
              )}
            </div>

            <div className="lr-m-ai-group">
              <span className="lr-m-ai-group-label">Scene &amp; Background</span>
              <div className="lr-m-chip-row">
                <button
                  type="button"
                  className={`lr-m-chip ${targetImageLayer?.mask?.enabled ? 'active' : ''}`}
                  disabled={!targetImageLayer}
                  onClick={() => {
                    onRemoveBackground();
                  }}
                  data-testid="mobile-ai-bg-remove-btn"
                >
                  <span>BG Remove</span>
                </button>
                <button
                  type="button"
                  className={`lr-m-chip ${skyLayer ? 'active' : ''}`}
                  disabled={!targetImageLayer}
                  onClick={() => {
                    onChangeActiveCategory('mask');
                    if (!skyLayer) onReplaceSky();
                  }}
                  data-testid="mobile-ai-sky-btn"
                >
                  <span>Sky Replace</span>
                </button>
                {onToggleLensBlur && (
                  <button
                    type="button"
                    className={`lr-m-chip ${lensBlur.enabled ? 'active' : ''}`}
                    disabled={!targetImageLayer}
                    onClick={() => {
                      setEffectsMode('lens-blur');
                      onChangeActiveCategory('effects');
                      if (!lensBlur.enabled) onToggleLensBlur(true);
                    }}
                    data-testid="mobile-ai-lens-blur-btn"
                  >
                    <span>Lens Blur</span>
                  </button>
                )}
              </div>
            </div>

            <div className="lr-m-ai-group">
              <span className="lr-m-ai-group-label">Retouch / Generative</span>
              <div className="lr-m-chip-row">
                <button
                  type="button"
                  className={`lr-m-chip ${activeTool === 'spot-heal' ? 'active' : ''}`}
                  disabled={!targetImageLayer}
                  onClick={() => {
                    setRetouchSub('heal');
                    onSelectTool('spot-heal');
                    onChangeActiveCategory('retouch');
                  }}
                  data-testid="mobile-ai-object-remove-btn"
                >
                  <span>Object Remove</span>
                </button>
                {onToggleExpand && (
                  <button
                    type="button"
                    className={`lr-m-chip ${expandActive ? 'active' : ''}`}
                    disabled={!targetImageLayer}
                    onClick={() => {
                      onToggleExpand(true);
                      onChangeActiveCategory('crop');
                    }}
                    data-testid="mobile-ai-extend-btn"
                  >
                    <span>BG Extend</span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </section>
      );
    }

    return null;
  };

  const railItems: {
    id: 'auto' | MobilePhotoCategory;
    label: string;
    Icon: typeof Sun;
    hasEdit?: boolean;
  }[] = [
    { id: 'auto', label: 'Auto', Icon: Sparkles, hasEdit: false },
    { id: 'ai', label: 'AI', Icon: Sparkles, hasEdit: editedDots.ai },
    { id: 'presets', label: 'Presets', Icon: SlidersHorizontal, hasEdit: editedDots.presets },
    { id: 'crop', label: 'Crop', Icon: Crop, hasEdit: editedDots.crop },
    { id: 'light', label: 'Light', Icon: Sun, hasEdit: editedDots.light },
    { id: 'color', label: 'Color', Icon: Palette, hasEdit: editedDots.color },
    { id: 'effects', label: 'Effects', Icon: Droplets, hasEdit: editedDots.effects },
    { id: 'detail', label: 'Detail', Icon: Focus, hasEdit: editedDots.detail },
    { id: 'optics', label: 'Optics', Icon: Aperture, hasEdit: editedDots.optics },
    { id: 'retouch', label: 'Retouch', Icon: Wand2, hasEdit: editedDots.retouch },
    { id: 'mask', label: 'Mask', Icon: CircleDashed, hasEdit: editedDots.mask },
  ];

  return (
    <div
      className={`lr-m-shell ${theme}`}
      data-testid="photo-mobile-workspace"
    >
      {/* 1. Slim Top Bar */}
      <header className="lr-m-topbar" aria-label="Mobile Photo Toolbar">
        <div className="lr-m-top-group">
          <button
            id="photo-mobile-back-btn"
            type="button"
            className="lr-m-top-btn"
            onClick={onBack}
            aria-label="Back to Studio"
            title="Back"
          >
            <ArrowLeft size={20} strokeWidth={1.85} />
          </button>
        </div>

        <div className="lr-m-top-group lr-m-top-center">
          <button
            id="photo-mobile-undo-btn"
            type="button"
            className="lr-m-top-btn"
            onClick={onUndo}
            disabled={!canUndo}
            aria-label="Undo"
            title="Undo"
          >
            <Undo2 size={18} strokeWidth={1.8} />
          </button>
          <button
            id="photo-mobile-redo-btn"
            type="button"
            className="lr-m-top-btn"
            onClick={onRedo}
            disabled={!canRedo}
            aria-label="Redo"
            title="Redo"
          >
            <Redo2 size={18} strokeWidth={1.8} />
          </button>
          <button
            id="photo-mobile-before-btn"
            type="button"
            className={`lr-m-top-btn ${effectiveBefore ? 'active' : ''}`}
            aria-pressed={effectiveBefore}
            onClick={onToggleBefore}
            aria-label="Toggle Before and After"
            title="Before / After (or press & hold photo)"
          >
            <SplitSquareHorizontal size={18} strokeWidth={1.8} />
          </button>
          {onRunAutopilot && (
            <button
              id="photo-mobile-autopilot-btn"
              type="button"
              className={`lr-m-sub-chip ${autopilotReport ? 'active' : ''}`}
              disabled={autopilotBusy || !targetImageLayer}
              onClick={onRunAutopilot}
              data-testid="mobile-autopilot-btn"
              aria-label="Run Autopilot"
              style={{ height: 26, padding: '0 9px', gap: 4, fontSize: 11 }}
            >
              <Sparkles size={12} />
              <span>Auto</span>
            </button>
          )}
        </div>

        <div className="lr-m-top-group">
          <button
            id="photo-mobile-export-btn"
            type="button"
            className="lr-m-top-btn"
            onClick={onOpenExport}
            aria-label="Export or Share"
            title="Export / Share"
          >
            <Share size={18} strokeWidth={1.8} />
          </button>
          <button
            id="photo-mobile-more-btn"
            type="button"
            className={`lr-m-top-btn ${moreMenuOpen ? 'active' : ''}`}
            aria-expanded={moreMenuOpen}
            aria-haspopup="menu"
            onClick={() => setMoreMenuOpen((v) => !v)}
            aria-label="More actions"
            title="More options"
          >
            <MoreHorizontal size={20} strokeWidth={1.85} />
          </button>
        </div>
      </header>

      {/* Compact Autopilot Suggestion Bar (Mobile) */}
      {autopilotReport && (
        <div
          data-testid="mobile-autopilot-strip"
          role="status"
          aria-live="polite"
          style={{
            display: 'flex',
            alignItems: 'center',
            gap: 6,
            padding: '5px 10px',
            minHeight: 36,
            background: '#111114',
            borderBottom: '1px solid rgba(255,255,255,0.08)',
            overflowX: 'auto',
            flexShrink: 0,
          }}
        >
          <div className="lr-m-chip-scroll" style={{ flex: 1, minWidth: 0 }}>
            {autopilotReport.hasLightSuggestions && onApplyAutopilotLight && (
              <button
                type="button"
                className={`lr-m-sub-chip ${autopilotLightApplied ? '' : 'active'}`}
                onClick={onApplyAutopilotLight}
                data-testid="mobile-autopilot-apply-light"
              >
                {autopilotLightApplied ? '✓ Light' : 'Apply Light'}
              </button>
            )}
            {autopilotReport.suggestUpscale2x && onRunUpscale && (
              <button
                type="button"
                className="lr-m-sub-chip"
                disabled={upscaleBusy}
                onClick={() => onRunUpscale(2)}
                data-testid="mobile-autopilot-upscale"
              >
                2× Upscale
              </button>
            )}
            {autopilotReport.suggestLensBlur && onToggleLensBlur && (
              <button
                type="button"
                className="lr-m-sub-chip"
                disabled={lensBlurBusy}
                onClick={() => {
                  onToggleLensBlur(true);
                  onChangeActiveCategory('effects');
                }}
                data-testid="mobile-autopilot-lens-blur"
              >
                Lens Blur
              </button>
            )}
            {autopilotReport.recommendations.length === 0 && (
              <span style={{ fontSize: 11, color: '#a1a1aa', whiteSpace: 'nowrap' }}>
                {autopilotReport.summary}
              </span>
            )}
          </div>
          {onDismissAutopilot && (
            <button
              type="button"
              className="lr-m-mini-action"
              onClick={onDismissAutopilot}
              aria-label="Dismiss Autopilot"
              style={{ width: 24, height: 24, flexShrink: 0 }}
            >
              <X size={13} />
            </button>
          )}
        </div>
      )}

      {/* Secondary Actions Popover Menu (•••) */}
      {moreMenuOpen && (
        <>
          <div
            className="lr-m-menu-backdrop"
            onClick={() => setMoreMenuOpen(false)}
            aria-hidden="true"
          />
          <div className="lr-m-more-menu" role="menu" data-testid="mobile-more-menu">
            <button
              type="button"
              role="menuitem"
              className="lr-m-menu-item"
              onClick={() => {
                setMoreMenuOpen(false);
                onImportImageClick();
              }}
            >
              <Upload size={15} />
              <span>Import Photo</span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="lr-m-menu-item"
              onClick={() => {
                setMoreMenuOpen(false);
                setLibrarySheetOpen(true);
              }}
            >
              <ImageIcon size={15} />
              <span>Photo Library (R2)</span>
            </button>
            <div className="lr-m-menu-sep" />
            <button
              type="button"
              role="menuitem"
              className="lr-m-menu-item"
              onClick={() => {
                setMoreMenuOpen(false);
                onCopyEdits();
              }}
            >
              <Copy size={15} />
              <span>Copy Edits</span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="lr-m-menu-item"
              disabled={!copiedEdits}
              onClick={() => {
                setMoreMenuOpen(false);
                onPasteEdits();
              }}
            >
              <ClipboardPaste size={15} />
              <span>Paste Edits</span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="lr-m-menu-item"
              onClick={() => {
                setMoreMenuOpen(false);
                setInfoSheetOpen(true);
              }}
            >
              <Info size={15} />
              <span>Image Info</span>
            </button>
            <button
              type="button"
              role="menuitem"
              className="lr-m-menu-item"
              onClick={() => {
                setMoreMenuOpen(false);
                onToggleTheme();
              }}
            >
              {theme === 'dark' ? <Sun size={15} /> : <Moon size={15} />}
              <span>{theme === 'dark' ? 'Light Theme' : 'Dark Theme'}</span>
            </button>
            <div className="lr-m-menu-sep" />
            <button
              id="photo-mobile-reset-all-btn"
              type="button"
              role="menuitem"
              className="lr-m-menu-item danger"
              disabled={!hasAnyEdits}
              onClick={() => {
                setMoreMenuOpen(false);
                onResetAll();
              }}
            >
              <RotateCcw size={15} />
              <span>Reset All Edits</span>
            </button>
          </div>
        </>
      )}

      {/* 2. Maximum-Height Canvas */}
      <main className="lr-m-canvas-area" data-testid="mobile-photo-canvas">
        {children}
      </main>

      {/* 3. Contextual Control Strip (Directly Below Photo; visible only when active) */}
      {renderContextualStrip()}

      {/* 4. Main Bottom Icon Rail (Single Scrollable Horizontal Bar) */}
      <nav className="lr-m-rail-wrap" aria-label="Photo Editing Tools">
        <div
          className={`lr-m-rail-fade lr-m-rail-fade-left ${railFadeLeft ? 'visible' : ''}`}
          aria-hidden="true"
        />
        <div
          ref={railRef}
          className="lr-m-rail"
          data-testid="mobile-bottom-icon-rail"
          onScroll={updateRailFades}
        >
          {railItems.map(({ id, label, Icon, hasEdit }) => {
            const isActive = id === 'auto' ? autoFlash : activeCategory === id;
            return (
              <button
                key={id}
                id={`photo-mobile-rail-${id}`}
                type="button"
                className={`lr-m-rail-item ${isActive ? 'active' : ''}`}
                aria-pressed={id === 'auto' ? undefined : activeCategory === id}
                onClick={() => {
                  if (id === 'auto') handleAutoTap();
                  else handleToggleCategory(id);
                }}
              >
                <span className="lr-m-rail-icon-box">
                  <Icon size={19} strokeWidth={1.75} />
                  {hasEdit && <i className="lr-m-rail-edit-dot" aria-label={`${label} edited`} />}
                </span>
                <span className="lr-m-rail-label">{label}</span>
                <span className="lr-m-rail-active-dot" aria-hidden="true" />
              </button>
            );
          })}
        </div>
        <div
          className={`lr-m-rail-fade lr-m-rail-fade-right ${railFadeRight ? 'visible' : ''}`}
          aria-hidden="true"
        />
      </nav>

      {/* Image Info Bottom Sheet */}
      {infoSheetOpen && (
        <div
          className="lr-m-sheet-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Image Info"
          onClick={() => setInfoSheetOpen(false)}
        >
          <div className="lr-m-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="lr-m-sheet-head">
              <strong>Image Info</strong>
              <button
                type="button"
                className="lr-m-sheet-close"
                onClick={() => setInfoSheetOpen(false)}
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>
            <div className="lr-m-info-grid">
              <div className="lr-m-info-row">
                <span>Title</span>
                <strong>{projectName || 'Studio Photo'}</strong>
              </div>
              <div className="lr-m-info-row">
                <span>Dimensions</span>
                <strong className="mono">
                  {docWidth} × {docHeight} px ({mp} MP)
                </strong>
              </div>
              <div className="lr-m-info-row">
                <span>Layers</span>
                <strong className="mono">{layers.length}</strong>
              </div>
              <div className="lr-m-info-row">
                <span>Active Preset</span>
                <strong>{targetImageLayer?.activeLut?.name ?? 'None'}</strong>
              </div>
              <div className="lr-m-info-row">
                <span>Local Masks</span>
                <strong className="mono">{localMasks.length}</strong>
              </div>
              <div className="lr-m-info-row">
                <span>Processing</span>
                <strong>100% Client-Side WebGL2</strong>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Compact R2 Stock & Project Photo Library Sheet */}
      {librarySheetOpen && (
        <div
          className="lr-m-sheet-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Photo Library"
          onClick={() => setLibrarySheetOpen(false)}
        >
          <div className="lr-m-sheet lr-m-library-sheet" onClick={(e) => e.stopPropagation()}>
            <div className="lr-m-sheet-head">
              <strong>Photos &amp; R2 Library</strong>
              <button
                type="button"
                className="lr-m-sheet-close"
                onClick={() => setLibrarySheetOpen(false)}
                aria-label="Close"
              >
                <X size={16} />
              </button>
            </div>
            <div className="lr-m-lib-grid">
              {projectPhotos.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  className={`lr-m-lib-tile ${p.id === activePhotoId ? 'active' : ''}`}
                  onClick={() => {
                    onSelectProjectPhoto(p.id);
                    setLibrarySheetOpen(false);
                  }}
                >
                  <img src={p.thumbUrl} alt={p.title} loading="lazy" />
                </button>
              ))}
              {PHOTO_STARTER_LIBRARY.slice(0, 24).map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={`lr-m-lib-tile ${item.id === activePhotoId ? 'active' : ''}`}
                  onClick={() => {
                    onOpenStockAsBase(item);
                    setLibrarySheetOpen(false);
                  }}
                >
                  <img src={item.thumbUrl} alt={item.title} loading="lazy" />
                </button>
              ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
