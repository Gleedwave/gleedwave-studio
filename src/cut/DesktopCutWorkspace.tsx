import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import {
  Bookmark,
  Camera,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronsUpDown,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileText,
  Film,
  FlipHorizontal,
  FlipVertical,
  Folder,
  FolderOpen,
  Gauge,
  Home,
  Image as ImageIcon,
  Layers,
  Link2,
  List,
  Lock,
  Magnet,
  Maximize2,
  Minimize2,
  MousePointer2,
  MoveHorizontal,
  Music,
  Pause,
  Play,
  Plus,
  Redo2,
  Repeat,
  RotateCcw,
  Save,
  Scissors,
  Search,
  Settings,
  SkipBack,
  SkipForward,
  Sliders,
  SlidersHorizontal,
  Sparkles,
  SplitSquareHorizontal,
  Subtitles,
  Trash2,
  Undo2,
  Unlink2,
  Unlock,
  Upload,
  Volume2,
  VolumeX,
  Flag,
  Wand2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { GleedwaveEmblem } from '../components/GleedwaveBrand';
import { renderVideoScope } from './colorUtils';
import { ClipContextMenu, type ClipContextMenuTarget } from './ClipContextMenu';
import { ClipWaveformCanvas } from './ClipWaveformCanvas';
import {
  AUDIO_FX_CATALOG,
  GLEEDWAVE_FX_MIME,
  getActiveCutDragPayload,
  isCutDragCompatibleWithClip,
  readCutDragPayload,
  setActiveCutDragPayload,
  type AudioFxPresetMeta,
} from './cutDragDrop';
import { CutMixerPanel } from './CutMixerPanel';
import { EffectsLibraryPanel, type EffectsTreeCategory } from './EffectsLibraryPanel';
import { ResolveAudioInspector } from './ResolveAudioInspector';
import { ResolveTitleInspector } from './ResolveTitleInspector';
import { SPEED_RAMP_PRESETS } from './keyframeEngine';
import {
  RESOLVE_EFFECT_CATALOG,
  RESOLVE_LUT_CATALOG,
  RESOLVE_TRANSITION_CATALOG,
  type ResolveLutPreset,
} from './libraryCatalog';
import {
  DEFAULT_CAPTION_STYLE,
  type CaptionCue,
  type CaptionStyle,
} from './srtUtils';
import { STOCK_4K_CLIPS, type Stock4kClip } from './stock4kCatalog';
import {
  DEFAULT_COLOR_GRADE,
  DEFAULT_COLOR_WHEEL,
  DEFAULT_TRANSFORM,
  OVERLAY_ELEMENT_PRESETS,
  TRACK_HEIGHT_PRESETS,
  VIDEO_BLEND_MODES,
  clipKey,
  fmtTimecode,
  type AudioChannelState,
  type AudioClip,
  type ClipColorGrade,
  type ClipTransform,
  type ColorWheelValue,
  type DeliverSettings,
  type ExtraTrack,
  type ExtraTrackKind,
  type LaneId,
  type MediaAsset,
  type OverlayClip,
  type ScopeMode,
  type SpeedRampPresetId,
  type TextClip,
  type TimelineMarker,
  type TimelineTool,
  type TrackHeightPreset,
  type TrackId,
  type TransitionKind,
  type VideoBlendMode,
  type VideoClip,
  type VideoEffectId,
  type VideoMaskShape,
  type ViewerZoomMode,
} from './types';
import type { ClipDragMode } from './MagneticTimeline';
import type { WebCodecsCapabilities } from './webCodecsPipeline';
import './cutDesktop.css';

type DesktopModeTab = 'media' | 'color' | 'timeline';
type DesktopLeftTab = 'media' | 'lut' | 'effect' | 'index' | 'sound';
type DesktopInspectorTab = 'video' | 'audio' | 'effects' | 'transition' | 'image' | 'file' | 'color' | 'masks' | 'export';
type DesktopScopeView = 'all' | 'parade' | 'waveform' | 'vectorscope';

const DEDICATED_SLIDER_FX_IDS = new Set<VideoEffectId>([
  'vignette',
  'sharpen',
  'gaussian-blur',
  'film-grain',
  'mirror-flip',
  'adjustment-clip',
]);

const COLOR_CREATIVE_FX = RESOLVE_EFFECT_CATALOG.filter(
  (fx) => !DEDICATED_SLIDER_FX_IDS.has(fx.id),
);

interface InputLutOption {
  id: string;
  label: string;
  category: string;
  gradePatch: Partial<ClipColorGrade>;
}

const LOG_TO_REC709_TRANSFORMS: InputLutOption[] = [
  {
    id: 'none',
    label: 'None (Rec.709 Native)',
    category: 'Log → Rec.709',
    gradePatch: {},
  },
  {
    id: 'slog3-rec709',
    label: 'Sony S-Log3 → Rec.709 Cine',
    category: 'Log → Rec.709',
    gradePatch: {
      contrast: 122,
      saturation: 118,
      exposure: 0.08,
      shadows: -12,
      highlights: 8,
      lift: { r: -0.02, g: 0, b: 0.03, y: -0.04 },
      gamma: { r: 0.02, g: 0.01, b: -0.01, y: 0.02 },
      gain: { r: 0.04, g: 0.02, b: -0.02, y: 0.05 },
    },
  },
  {
    id: 'arri-logc3',
    label: 'ARRI LogC3 → Rec.709',
    category: 'Log → Rec.709',
    gradePatch: {
      contrast: 116,
      saturation: 112,
      temperature: 6,
      lift: { r: -0.03, g: 0.01, b: 0.04, y: -0.02 },
      gamma: { r: 0.02, g: 0.02, b: 0, y: 0.01 },
      gain: { r: 0.05, g: 0.03, b: -0.03, y: 0.03 },
    },
  },
  {
    id: 'red-ipp2',
    label: 'RED IPP2 → Rec.709 Filmic',
    category: 'Log → Rec.709',
    gradePatch: {
      contrast: 124,
      saturation: 114,
      exposure: 0.05,
      lift: { r: -0.04, g: 0, b: 0.05, y: -0.05 },
      gain: { r: 0.06, g: 0.02, b: -0.04, y: 0.04 },
    },
  },
];

const AUDIO_TRANSITION_PRESETS: Array<{
  id: string;
  name: string;
  desc: string;
  patch: { fadeIn?: number; fadeOut?: number };
}> = [
  { id: 'aud-const-power', name: 'Constant Power Crossfade', desc: '0.6s smooth in + out', patch: { fadeIn: 0.6, fadeOut: 0.6 } },
  { id: 'aud-fade-in', name: 'Exponential Fade In', desc: '1.0s gentle swell in', patch: { fadeIn: 1.0 } },
  { id: 'aud-fade-out', name: 'Exponential Fade Out', desc: '1.2s natural tail out', patch: { fadeOut: 1.2 } },
  { id: 'aud-quick-dip', name: 'Quick Cut De-Click', desc: '0.15s anti-pop edges', patch: { fadeIn: 0.15, fadeOut: 0.15 } },
];

const SPEED_PRESETS = [
  { id: 'speed-0.25', name: '0.25× Ultra Slow-Mo', speed: 0.25, tag: 'Retime' },
  { id: 'speed-0.5', name: '0.5× Smooth Slow-Mo', speed: 0.5, tag: 'Retime' },
  { id: 'speed-0.75', name: '0.75× Cinematic Drift', speed: 0.75, tag: 'Retime' },
  { id: 'speed-1.0', name: '1.0× Real-Time Normal', speed: 1.0, tag: 'Retime' },
  { id: 'speed-1.5', name: '1.5× Energetic Pace', speed: 1.5, tag: 'Retime' },
  { id: 'speed-2.0', name: '2.0× Hyper / Time-Lapse', speed: 2.0, tag: 'Retime' },
  { id: 'speed-4.0', name: '4.0× Fast Forward', speed: 4.0, tag: 'Retime' },
];

const VIDEO_SPEED_CURVE_IDS: SpeedRampPresetId[] = [
  'constant',
  'hero',
  'bullet',
  'montage',
  'jump-cut',
  'flash-in',
  'flash-out',
];


const MASK_SHAPES: { id: VideoMaskShape; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'linear', label: 'Linear Split' },
  { id: 'radial', label: 'Radial Vignette' },
  { id: 'rectangle', label: 'Rectangle' },
  { id: 'rounded', label: 'Rounded Box' },
  { id: 'circle', label: 'Circle' },
  { id: 'oval', label: 'Oval Portrait' },
  { id: 'split-left', label: 'Half Left' },
];

interface DesktopColorWheelProps {
  id: string;
  label: string;
  value: ColorWheelValue;
  onStartEdit?: () => void;
  onChange: (next: ColorWheelValue) => void;
}

function DesktopColorWheel({
  id,
  label,
  value,
  onStartEdit,
  onChange,
}: DesktopColorWheelProps) {
  const discRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  const puckX = Math.max(-0.88, Math.min(0.88, (value.b - value.r) * 0.72));
  const puckY = Math.max(-0.88, Math.min(0.88, (value.g - (value.r + value.b) * 0.5) * 0.85));

  const updateFromPointer = (e: ReactPointerEvent<HTMLDivElement>) => {
    const el = discRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const radius = rect.width / 2;
    let nx = (e.clientX - cx) / radius;
    let ny = (e.clientY - cy) / radius;
    const mag = Math.hypot(nx, ny);
    if (mag > 1) {
      nx /= mag;
      ny /= mag;
    }
    const r = Number(Math.max(-1, Math.min(1, -nx * 0.85 - ny * 0.45)).toFixed(2));
    const g = Number(Math.max(-1, Math.min(1, ny * 0.95)).toFixed(2));
    const b = Number(Math.max(-1, Math.min(1, nx * 0.85 - ny * 0.45)).toFixed(2));
    onChange({ ...value, r, g, b });
  };

  const formattedY = value.y >= 0 ? `+${value.y.toFixed(2)}` : value.y.toFixed(2);

  return (
    <div className="cut-desk-wheel-col">
      <div className="cut-desk-wheel-top">
        <span>{label}</span>
        <button
          id={`${id}-reset`}
          type="button"
          className="cut-desk-wheel-reset"
          title={`Reset ${label}`}
          aria-label={`Reset ${label}`}
          onClick={() => {
            onStartEdit?.();
            onChange({ ...DEFAULT_COLOR_WHEEL });
          }}
        >
          <RotateCcw size={10} />
        </button>
      </div>
      <div
        ref={discRef}
        id={id}
        className="cut-desk-wheel-disc"
        role="slider"
        aria-label={`${label} color wheel`}
        aria-valuenow={Math.round(value.y * 100)}
        tabIndex={0}
        onDoubleClick={() => {
          onStartEdit?.();
          onChange({ ...DEFAULT_COLOR_WHEEL });
        }}
        onPointerDown={(e) => {
          onStartEdit?.();
          draggingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          updateFromPointer(e);
        }}
        onPointerMove={(e) => {
          if (draggingRef.current) updateFromPointer(e);
        }}
        onPointerUp={() => {
          draggingRef.current = false;
        }}
      >
        <div className="cut-desk-wheel-cross-h" />
        <div className="cut-desk-wheel-cross-v" />
        <div
          className="cut-desk-wheel-puck"
          style={{ left: `${50 + puckX * 42}%`, top: `${50 + puckY * 42}%` }}
        />
      </div>
      <input
        id={`${id}-y`}
        type="range"
        min={-1}
        max={1}
        step={0.01}
        value={value.y}
        aria-label={`${label} luminance`}
        className="cut-desk-wheel-luma"
        onPointerDown={() => onStartEdit?.()}
        onChange={(e) => onChange({ ...value, y: Number(e.target.value) })}
      />
      <span className="cut-desk-wheel-val cut-desk-mono">
        {label}: {formattedY}
      </span>
    </div>
  );
}

export interface DesktopCutWorkspaceProps {
  projectName: string;
  hasUnsavedChanges: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  onNavigateHome: () => void;
  onSaveProject: () => void;
  onOpenProject: () => void;
  onOpenShortcuts: () => void;
  proxyMode: boolean;
  onToggleProxyMode: () => void;
  safeGuides: boolean;
  onToggleSafeGuides: () => void;
  autoReframe: boolean;
  onToggleAutoReframe: () => void;

  webCodecsCaps: WebCodecsCapabilities | null;
  isolated: boolean;

  mediaBin: MediaAsset[];
  mediaBinById: Map<string, MediaAsset>;
  v1Clips: VideoClip[];
  v2Clips: VideoClip[];
  a1Clips: AudioClip[];
  a2Clips: AudioClip[];
  t1Clips: TextClip[];
  o1Clips: OverlayClip[];
  markers?: TimelineMarker[];
  extraTracks?: ExtraTrack[];
  trackOrder?: LaneId[];
  trackHeights?: Partial<Record<LaneId, number>>;
  lockedTracks?: Partial<Record<LaneId, boolean>>;
  hiddenTracks?: Partial<Record<LaneId, boolean>>;
  magneticRipple?: boolean;
  linkToggleState?: 'unlink' | 'link' | 'disabled';
  masterGainDb?: number;
  masterMuted?: boolean;
  activeV1Clip: VideoClip | null;
  activeV1Asset: MediaAsset | null;
  gradingTargetV1: VideoClip | null;
  selectedKeys: string[];
  onSelectKeys: (keys: string[]) => void;

  playhead: number;
  totalDuration: number;
  shuttleRate: number;
  loopPlayback: boolean;
  inPoint: number | null;
  outPoint: number | null;
  timelineTool: TimelineTool;
  snapEnabled: boolean;
  zoom: number;
  v2Visible: boolean;
  channels: Record<'V1' | 'A1' | 'A2', AudioChannelState>;
  meterLevels: { V1: number; A1: number; A2: number; MASTER: number };

  onSelectTool: (tool: TimelineTool) => void;
  onToggleSnap: () => void;
  onToggleMagneticRipple?: () => void;
  onSetZoom: (zoom: number) => void;
  onFitZoom?: (viewportWidthPx: number) => void;
  onToggleV2Visible: () => void;
  onUpdateChannel: (
    track: 'V1' | 'A1' | 'A2',
    patch: Partial<AudioChannelState>,
  ) => void;
  onChangeMasterGain?: (db: number) => void;
  onToggleMasterMute?: () => void;
  onAddTrack?: (kind: ExtraTrackKind) => void;
  onRemoveTrack?: (id: LaneId) => void;
  onReorderTracks?: (nextOrder: LaneId[]) => void;
  onSetTrackRowHeight?: (track: LaneId, px: number) => void;
  onApplyTrackHeightPreset?: (preset: TrackHeightPreset) => void;
  onToggleLockTrack?: (track: LaneId) => void;
  onToggleExtraTrackHidden?: (id: LaneId) => void;
  onSetPlayhead: (t: number) => void;
  onTogglePlay: () => void;
  onPrevCut: () => void;
  onNextCut: () => void;
  onToggleLoop: () => void;
  onSetInPoint: () => void;
  onSetOutPoint: () => void;

  onAddStockClip: (clip: Stock4kClip) => void;
  onAddAssetToTimeline: (asset: MediaAsset, track: 'V1' | 'V2' | 'A1' | 'A2') => void;
  onDropMediaToTrack?: (
    asset: MediaAsset,
    targetTrack: LaneId | '__CREATE_VIDEO__' | '__CREATE_AUDIO__',
    startTime: number,
  ) => void;
  onTriggerImport: () => void;
  onOpenStockPhotos: () => void;
  onSplitAtTime: (time: number) => void;
  onDeleteSelected: () => void;
  onRippleDeleteSelected?: () => void;
  onCreateCompoundClip?: () => void;
  onCopyClip?: () => void;
  onCutClip?: (ripple: boolean) => void;
  onRemoveClipAttributes?: (track: TrackId, clipId: string) => void;
  onNormalizeAudioClip?: (track: TrackId, clipId: string) => void;
  onDuplicateSelected?: () => void;
  onToggleLinkSelected?: () => void;
  onAddMarker?: () => void;
  onAddQuickText: () => void;
  onAddTitlePreset?: (
    preset: Omit<TextClip, 'id' | 'track' | 'start'>,
    label?: string,
    atTime?: number,
  ) => void;
  onPatchT1?: (id: string, patch: Partial<TextClip>, recordHistory?: boolean) => void;
  onToggleEffect?: (effectId: VideoEffectId) => void;
  onApplyEffectToClip?: (
    track: 'V1' | 'V2',
    clipId: string,
    effectId: VideoEffectId,
    intensity?: number,
  ) => void;
  onApplyAudioEffectToClip?: (
    track: 'A1' | 'A2',
    clipId: string,
    preset: AudioFxPresetMeta,
  ) => void;
  onApplyTransitionToClip?: (
    track: 'V1' | 'V2',
    clipId: string,
    kind: TransitionKind,
    duration: number,
  ) => void;
  onApplyFilterToClip?: (
    track: 'V1' | 'V2',
    clipId: string,
    grade: Partial<ClipColorGrade>,
    label: string,
  ) => void;
  onApplyAudioTransition?: (patch: { fadeIn?: number; fadeOut?: number }, label: string) => void;
  onAddOverlayPreset: (preset: (typeof OVERLAY_ELEMENT_PRESETS)[number]) => void;

  onStartClipEditHistory: () => void;
  onUpdateClipTiming: (
    track: TrackId,
    clipId: string,
    patch: Partial<Pick<VideoClip, 'start' | 'duration' | 'sourceStart'>>,
    dragMode?: ClipDragMode,
  ) => void;
  onMoveClip2D?: (params: {
    mediaType: 'video' | 'audio';
    clipId: string;
    targetTrack: LaneId | '__CREATE_VIDEO__' | '__CREATE_AUDIO__';
    newStart: number;
  }) => void;
  onFinishClipDrag: (track: TrackId, moved: boolean) => void;

  captionCues?: CaptionCue[];
  captionStyle?: CaptionStyle;
  captionsVisible?: boolean;
  onToggleCaptionsVisible?: () => void;
  onAddCaptionCue?: () => void;
  onUpdateCaptionCue?: (id: string, patch: Partial<CaptionCue>) => void;
  onDeleteCaptionCue?: (id: string) => void;
  onUpdateCaptionStyle?: (patch: Partial<CaptionStyle>) => void;
  onAutoGenerateCaptions?: () => Promise<number>;
  onExportSrt?: () => void;

  viewerNode: ReactNode;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  imageRef: React.RefObject<HTMLImageElement | null>;
  splitWipeEnabled: boolean;
  onToggleSplitWipe: () => void;
  viewerZoom: ViewerZoomMode;
  onChangeViewerZoom: (zoom: ViewerZoomMode) => void;
  scopeRedrawTick: number;

  onPatchV1Color: (
    clipId: string,
    patch: Partial<ClipColorGrade>,
    recordHistory?: boolean,
  ) => void;
  onPatchV1: (
    clipId: string,
    patch: Partial<VideoClip>,
    recordHistory?: boolean,
  ) => void;
  onPatchV1Transform?: (clipId: string, patch: Partial<ClipTransform>) => void;
  selectedAudio?: { track: 'A1' | 'A2'; clip: AudioClip } | null;
  onPatchAudio?: (
    track: 'A1' | 'A2',
    clipId: string,
    patch: Partial<AudioClip>,
    recordHistory?: boolean,
  ) => void;
  onRecordHistory?: () => void;
  onFreezeFrame?: () => void;
  onApplyLutPreset: (lut: ResolveLutPreset) => void;
  onImportCubeFile: (file: File) => void;
  onResetGrade: (clipId: string) => void;

  deliver: DeliverSettings;
  onChangeDeliver: (next: DeliverSettings) => void;
  statusMessage: string;
  onRenderImmediate: () => void;
  onOpenExportModal: () => void;
  loadingStockId: string | null;
}

export function DesktopCutWorkspace({
  projectName,
  hasUnsavedChanges,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  onNavigateHome,
  onSaveProject,
  onOpenProject,
  onOpenShortcuts,
  proxyMode,
  onToggleProxyMode,
  safeGuides,
  onToggleSafeGuides,
  autoReframe,
  onToggleAutoReframe,
  webCodecsCaps,
  isolated,
  mediaBin,
  mediaBinById,
  v1Clips,
  v2Clips,
  a1Clips,
  a2Clips,
  t1Clips,
  o1Clips,
  markers = [],
  extraTracks = [],
  trackOrder = [],
  trackHeights = {},
  lockedTracks = {},
  hiddenTracks = {},
  magneticRipple = false,
  linkToggleState = 'disabled',
  masterGainDb = 0,
  masterMuted = false,
  activeV1Clip,
  activeV1Asset,
  gradingTargetV1,
  selectedKeys,
  onSelectKeys,
  playhead,
  totalDuration,
  shuttleRate,
  loopPlayback,
  inPoint,
  outPoint,
  timelineTool,
  snapEnabled,
  zoom,
  v2Visible,
  channels,
  meterLevels,
  onSelectTool,
  onToggleSnap,
  onToggleMagneticRipple,
  onSetZoom,
  onFitZoom,
  onToggleV2Visible,
  onUpdateChannel,
  onChangeMasterGain,
  onToggleMasterMute,
  onAddTrack,
  onRemoveTrack,
  onReorderTracks,
  onSetTrackRowHeight,
  onApplyTrackHeightPreset,
  onToggleLockTrack,
  onToggleExtraTrackHidden,
  onSetPlayhead,
  onTogglePlay,
  onPrevCut,
  onNextCut,
  onToggleLoop,
  onSetInPoint,
  onSetOutPoint,
  onAddStockClip,
  onAddAssetToTimeline,
  onDropMediaToTrack,
  onTriggerImport,
  onOpenStockPhotos,
  onSplitAtTime,
  onDeleteSelected,
  onRippleDeleteSelected,
  onCreateCompoundClip,
  onCopyClip,
  onCutClip,
  onRemoveClipAttributes,
  onNormalizeAudioClip,
  onDuplicateSelected,
  onToggleLinkSelected,
  onAddMarker,
  onAddQuickText: _onAddQuickText,
  onAddTitlePreset,
  onPatchT1,
  onToggleEffect,
  onApplyEffectToClip,
  onApplyAudioEffectToClip,
  onApplyTransitionToClip,
  onApplyFilterToClip,
  onApplyAudioTransition,
  onAddOverlayPreset,
  onStartClipEditHistory,
  onUpdateClipTiming,
  onMoveClip2D,
  onFinishClipDrag,
  captionCues = [],
  captionStyle: _captionStyle = DEFAULT_CAPTION_STYLE,
  captionsVisible = true,
  onToggleCaptionsVisible,
  onAddCaptionCue,
  onUpdateCaptionCue,
  onDeleteCaptionCue,
  onUpdateCaptionStyle: _onUpdateCaptionStyle,
  onAutoGenerateCaptions,
  onExportSrt,
  viewerNode,
  videoRef,
  imageRef,
  splitWipeEnabled,
  onToggleSplitWipe,
  viewerZoom,
  onChangeViewerZoom,
  scopeRedrawTick,
  onPatchV1Color,
  onPatchV1,
  onPatchV1Transform,
  selectedAudio = null,
  onPatchAudio,
  onRecordHistory,
  onFreezeFrame,
  onApplyLutPreset,
  onImportCubeFile,
  onResetGrade,
  deliver,
  onChangeDeliver,
  statusMessage,
  onRenderImmediate,
  onOpenExportModal,
  loadingStockId,
}: DesktopCutWorkspaceProps) {
  const [modeTab, setModeTab] = useState<DesktopModeTab>('color');
  const [leftTab, setLeftTab] = useState<DesktopLeftTab>('media');
  const [requestedFxCategory] = useState<{
    category: EffectsTreeCategory;
    nonce: number;
  } | null>(null);
  const [activeBin, setActiveBin] = useState<'master' | 'keywords' | 'collections'>('master');
  const [mediaFilter, setMediaFilter] = useState<'all' | 'video' | 'image' | 'audio'>('all');
  const [leftPanelWidth, setLeftPanelWidth] = useState<number>(380);
  const [rightPanelWidth, setRightPanelWidth] = useState<number>(() =>
    typeof window !== 'undefined' && window.innerWidth <= 1340 ? 296 : 324,
  );
  const [mixerVisible, setMixerVisible] = useState<boolean>(true);
  const [rightUtilityTab, setRightUtilityTab] = useState<
    'inspector' | 'metadata' | 'quick-export'
  >('inspector');
  const [selectedCueId, setSelectedCueId] = useState<string | null>(null);
  const [subGenState, setSubGenState] = useState<{
    running: boolean;
    step: string;
    progress: number;
  }>({ running: false, step: '', progress: 0 });
  const [subEmptyAudioWarning, setSubEmptyAudioWarning] = useState<string | null>(null);

  const [inspectorTab, setInspectorTab] = useState<DesktopInspectorTab>('video');
  const [scopeView, setScopeView] = useState<DesktopScopeView>('all');
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [timelineCollapsed, setTimelineCollapsed] = useState(false);
  const [timelineHeight, setTimelineHeight] = useState<number>(() => {
    if (typeof window === 'undefined') return 360;
    const vh = window.innerHeight;
    if (vh <= 760) return Math.max(260, Math.round(vh * 0.45));
    return Math.max(320, Math.min(440, Math.round(vh * 0.46)));
  });

  const [isFullScreen, setIsFullScreen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [addTrackMenuOpen, setAddTrackMenuOpen] = useState(false);
  const [trackSettingsId, setTrackSettingsId] = useState<LaneId | null>(null);
  const [localMasterGainDb, setLocalMasterGainDb] = useState(0);
  const [localMasterMuted, setLocalMasterMuted] = useState(false);
  const [monitorDimmed, setMonitorDimmed] = useState(false);
  const [positionLock, setPositionLock] = useState(false);
  const [panelQuery, setPanelQuery] = useState('');
  const [inputLutId, setInputLutId] = useState<string>('none');
  const [webGpuReady, setWebGpuReady] = useState<boolean>(false);
  const [hevcSupported, setHevcSupported] = useState<boolean>(false);
  const [exportCodecChoice, setExportCodecChoice] = useState<'h265-10bit' | 'h264-mp4' | 'vp9-webm'>('h264-mp4');
  const [snapGuideTime, setSnapGuideTime] = useState<number | null>(null);
  const [dragDropHint, setDragDropHint] = useState<
    LaneId | '__CREATE_VIDEO__' | '__CREATE_AUDIO__' | null
  >(null);
  const [draggingClipId, setDraggingClipId] = useState<string | null>(null);
  const [fxHoverTarget, setFxHoverTarget] = useState<{
    clipId: string;
    compatible: boolean;
    label: string;
  } | null>(null);
  const [clipContextMenu, setClipContextMenu] = useState<ClipContextMenuTarget | null>(null);
  const [clipModal, setClipModal] = useState<
    | null
    | {
        kind: 'duration' | 'speed' | 'attributes';
        clipId: string;
        storageTrack: TrackId;
        clipKind: 'video' | 'audio';
        clipName: string;
        value: string;
        meta?: { start: number; duration: number; speed: number; codec?: string; resolution?: string; fps?: number };
      }
  >(null);

  // Always clear FX drag highlight on dragend or drop anywhere in window
  useEffect(() => {
    const clearFxDrag = () => {
      setFxHoverTarget(null);
      setActiveCutDragPayload(null);
    };
    window.addEventListener('dragend', clearFxDrag);
    window.addEventListener('drop', clearFxDrag);
    return () => {
      window.removeEventListener('dragend', clearFxDrag);
      window.removeEventListener('drop', clearFxDrag);
    };
  }, []);

  // Resolve-style SMPTE timecode starting at 01:00:00;00 (30fps)
  const fmtResolveTimecode = useCallback((sec: number): string => {
    const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
    const totalFrames = Math.round(safe * 30);
    const ff = totalFrames % 30;
    const totalSec = Math.floor(totalFrames / 30);
    const ss = totalSec % 60;
    const mm = Math.floor(totalSec / 60) % 60;
    const hh = 1 + Math.floor(totalSec / 3600);
    const p2 = (n: number) => String(n).padStart(2, '0');
    return `${p2(hh)}:${p2(mm)}:${p2(ss)};${p2(ff)}`;
  }, []);

  const fmtClipDurationTc = useCallback((sec: number): string => {
    const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
    const totalFrames = Math.round(safe * 30);
    const ff = totalFrames % 30;
    const totalSec = Math.floor(totalFrames / 30);
    const ss = totalSec % 60;
    const mm = Math.floor(totalSec / 60);
    const p2 = (n: number) => String(n).padStart(2, '0');
    return mm > 0 ? `${p2(mm)}:${p2(ss)};${p2(ff)}` : `${p2(ss)};${p2(ff)}`;
  }, []);

  const cubeInputRef = useRef<HTMLInputElement | null>(null);
  const paradeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const waveformCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const vectorCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const singleScopeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const timelineScrollRef = useRef<HTMLDivElement | null>(null);
  const headersScrollRef = useRef<HTMLDivElement | null>(null);
  const workspaceRootRef = useRef<HTMLDivElement | null>(null);

  // Keep timeline height balanced on viewport resize
  useEffect(() => {
    const onResize = () => {
      const vh = window.innerHeight;
      setTimelineHeight((cur) => {
        const minH = vh <= 760 ? 260 : 300;
        const maxH = Math.max(minH, Math.round(vh * 0.68));
        return Math.max(minH, Math.min(maxH, cur));
      });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const effectiveMasterGainDb = onChangeMasterGain ? masterGainDb : localMasterGainDb;
  const effectiveMasterMuted = onToggleMasterMute ? masterMuted : localMasterMuted;
  const handleMasterGainChange = useCallback(
    (db: number) => {
      if (onChangeMasterGain) onChangeMasterGain(db);
      else setLocalMasterGainDb(db);
    },
    [onChangeMasterGain],
  );
  const handleMasterMuteToggle = useCallback(() => {
    if (onToggleMasterMute) onToggleMasterMute();
    else setLocalMasterMuted((m) => !m);
  }, [onToggleMasterMute]);

  const extraById = useMemo(() => {
    const m = new Map<LaneId, ExtraTrack>();
    for (const x of extraTracks) m.set(x.id, x);
    return m;
  }, [extraTracks]);

  // Strict DaVinci-style track ordering:
  // 1) SUB1 at very top
  // 2) Video tracks highest down to V1 (V3 -> V2 -> V1)
  // 3) Audio tracks strictly below (A1 -> A2 -> A3+)
  const orderedTracks: LaneId[] = useMemo(() => {
    const videoTracks = new Set<LaneId>(['V1', 'V2']);
    const audioTracks = new Set<LaneId>(['A1', 'A2']);
    for (const ex of extraTracks) {
      if (ex.kind === 'video') videoTracks.add(ex.id);
      else if (ex.kind === 'audio' || ex.kind === 'sfx') audioTracks.add(ex.id);
    }
    const orderIndex = new Map<string, number>();
    (trackOrder ?? []).forEach((id, idx) => orderIndex.set(id, idx));
    const parseTrackNum = (id: string) => {
      const m = id.match(/\d+$/);
      return m ? Number(m[0]) : 0;
    };
    const sortedVideo = Array.from(videoTracks).sort((a, b) => {
      const ia = orderIndex.get(a);
      const ib = orderIndex.get(b);
      if (ia !== undefined && ib !== undefined && ia !== ib) return ia - ib;
      return parseTrackNum(b) - parseTrackNum(a);
    });
    const sortedAudio = Array.from(audioTracks).sort((a, b) => {
      const ia = orderIndex.get(a);
      const ib = orderIndex.get(b);
      if (ia !== undefined && ib !== undefined && ia !== ib) return ia - ib;
      return parseTrackNum(a) - parseTrackNum(b);
    });
    return ['SUB1', ...sortedVideo, ...sortedAudio];
  }, [extraTracks, trackOrder]);

  const nextVideoTrackLabel = useMemo(() => {
    const existing = new Set(orderedTracks);
    let n = 3;
    while (existing.has(`V${n}`)) n += 1;
    return `V${n}`;
  }, [orderedTracks]);

  const nextAudioTrackLabel = useMemo(() => {
    const existing = new Set(orderedTracks);
    let n = 3;
    while (existing.has(`A${n}`)) n += 1;
    return `A${n}`;
  }, [orderedTracks]);

  const defaultRowHeight = useCallback((id: LaneId): number => {
    if (id === 'SUB1') return 36; // 34px-38px
    if (id.startsWith('V')) return 50; // 48px-54px
    if (id.startsWith('A') || id.startsWith('S')) return 44; // 42px-48px
    return 44;
  }, []);

  const getRowHeight = useCallback(
    (id: LaneId): number => {
      const explicit = trackHeights[id];
      if (typeof explicit === 'number' && Number.isFinite(explicit)) {
        const minH = id === 'SUB1' ? 34 : id.startsWith('V') ? 48 : 42;
        return Math.max(minH, Math.min(96, Math.round(explicit)));
      }
      return defaultRowHeight(id);
    },
    [trackHeights, defaultRowHeight],
  );

  const toggleExpandRow = useCallback(
    (id: LaneId) => {
      if (!onSetTrackRowHeight) return;
      const base = defaultRowHeight(id);
      const cur = getRowHeight(id);
      onSetTrackRowHeight(id, cur > base + 10 ? base : Math.min(84, base + 24));
    },
    [defaultRowHeight, getRowHeight, onSetTrackRowHeight],
  );

  const hasAnyAudio =
    a1Clips.length > 0 ||
    a2Clips.length > 0 ||
    v1Clips.some((c) => c.kind === 'video' && !c.audioDetached) ||
    v2Clips.some((c) => c.kind === 'video' && !c.audioDetached);


  // DaVinci-style Auto-Generate Subtitles with step progress & empty-audio guard
  const handleRunAutoSubtitles = useCallback(async () => {
    if (subGenState.running) return;
    setSubEmptyAudioWarning(null);
    if (!hasAnyAudio) {
      setSubEmptyAudioWarning(
        'No audio clips found on the timeline. Add a video with audio or an audio clip on A1/A2 first.',
      );
      return;
    }
    setSubGenState({ running: true, step: '1/3 Scanning timeline audio tracks…', progress: 24 });
    await new Promise((r) => window.setTimeout(r, 240));
    setSubGenState({ running: true, step: '2/3 Detecting speech segments & timing…', progress: 62 });
    await new Promise((r) => window.setTimeout(r, 260));
    setSubGenState({ running: true, step: '3/3 Building SUB1 subtitle blocks…', progress: 92 });
    await new Promise((r) => window.setTimeout(r, 180));
    if (onAutoGenerateCaptions) {
      await onAutoGenerateCaptions();
    }
    setSubGenState({ running: false, step: '', progress: 0 });
  }, [subGenState.running, hasAnyAudio, onAutoGenerateCaptions]);

  // Clear empty-audio warning automatically once audio is added
  useEffect(() => {
    if (hasAnyAudio && subEmptyAudioWarning) {
      setSubEmptyAudioWarning(null);
    }
  }, [hasAnyAudio, subEmptyAudioWarning]);

  // Detect real browser WebGPU + WebCodecs 10-bit H.265 support (strictly client-side)
  useEffect(() => {
    let cancelled = false;
    const nav = navigator as Navigator & { gpu?: { requestAdapter: () => Promise<unknown> } };
    if (nav.gpu && typeof nav.gpu.requestAdapter === 'function') {
      nav.gpu
        .requestAdapter()
        .then((adapter) => {
          if (!cancelled) setWebGpuReady(Boolean(adapter));
        })
        .catch(() => {
          if (!cancelled) setWebGpuReady(false);
        });
    }
    const w = window as unknown as {
      VideoEncoder?: {
        isConfigSupported?: (cfg: Record<string, unknown>) => Promise<{ supported?: boolean }>;
      };
    };
    if (w.VideoEncoder?.isConfigSupported) {
      w.VideoEncoder.isConfigSupported({
        codec: 'hvc1.2.4.L123.B0',
        width: 1920,
        height: 1080,
        bitrate: 12_000_000,
        framerate: 30,
      })
        .then((res) => {
          if (!cancelled) {
            const ok = Boolean(res?.supported);
            setHevcSupported(ok);
            if (ok) setExportCodecChoice('h265-10bit');
          }
        })
        .catch(() => {
          if (!cancelled) setHevcSupported(false);
        });
    }
    return () => {
      cancelled = true;
    };
  }, []);

  // Keyboard shortcuts: F to toggle Full Screen, Esc to exit Full Screen
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditingField =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (e.key === 'Escape' && isFullScreen) {
        e.preventDefault();
        setIsFullScreen(false);
        return;
      }
      if (!isEditingField && !e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setIsFullScreen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFullScreen]);

  // Safe Home navigation: prompt only if unsaved changes exist
  const handleHomeClick = useCallback(() => {
    if (hasUnsavedChanges) {
      const confirmed = window.confirm(
        'You have unsaved timeline edits. Return to Gleedwave Studio Home?',
      );
      if (!confirmed) return;
    }
    onNavigateHome();
  }, [hasUnsavedChanges, onNavigateHome]);

  // Mode tab switching coordinates panels cleanly
  const handleModeTab = (tab: DesktopModeTab) => {
    setModeTab(tab);
    if (tab === 'media') {
      setLeftCollapsed(false);
      setLeftTab('media');
    } else if (tab === 'color') {
      setRightCollapsed(false);
      setInspectorTab('color');
    } else if (tab === 'timeline') {
      setTimelineCollapsed(false);
    }
  };

  // Drag-resize left panel width (280px..560px)
  const startLeftPanelResize = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startX = e.clientX;
    const origW = leftPanelWidth;
    const onMove = (ev: PointerEvent) => {
      const minW = leftTab === 'effect' ? 360 : 280;
      const maxW = Math.min(560, Math.round(window.innerWidth * 0.42));
      const next = Math.max(minW, Math.min(maxW, origW + (ev.clientX - startX)));
      setLeftPanelWidth(next);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Drag-resize right Inspector panel width (286px..376px)
  const startRightPanelResize = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startX = e.clientX;
    const origW = rightPanelWidth;
    const onMove = (ev: PointerEvent) => {
      const next = Math.max(286, Math.min(376, origW - (ev.clientX - startX)));
      setRightPanelWidth(next);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Drag-resize bottom timeline dock height
  const startTimelineResize = (e: ReactPointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    const startY = e.clientY;
    const origH = timelineCollapsed ? 280 : timelineHeight;
    if (timelineCollapsed) setTimelineCollapsed(false);
    const onMove = (ev: PointerEvent) => {
      const vh = window.innerHeight;
      const minH = vh <= 760 ? 220 : 240;
      const maxH = Math.max(minH + 80, Math.round(vh * 0.7));
      const next = Math.max(minH, Math.min(maxH, origH - (ev.clientY - startY)));
      setTimelineHeight(next);
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Active color grade (falls back to default when no clip is on V1)
  const activeGrade: ClipColorGrade = useMemo(
    () => (gradingTargetV1?.color ? gradingTargetV1.color : DEFAULT_COLOR_GRADE),
    [gradingTargetV1],
  );

  // Live Multi-Scope rendering directly from active video/image frame + grade
  useEffect(() => {
    if (rightCollapsed || isFullScreen) return;
    let rafId = 0;

    const drawScopes = () => {
      const src =
        activeV1Clip?.kind === 'image' ? imageRef.current : videoRef.current;
      if (scopeView === 'all') {
        if (paradeCanvasRef.current) {
          renderVideoScope(paradeCanvasRef.current, src, 'parade', activeGrade);
        }
        if (waveformCanvasRef.current) {
          renderVideoScope(waveformCanvasRef.current, src, 'waveform', activeGrade);
        }
        if (vectorCanvasRef.current) {
          renderVideoScope(vectorCanvasRef.current, src, 'vectorscope', activeGrade);
        }
      } else if (singleScopeCanvasRef.current) {
        renderVideoScope(singleScopeCanvasRef.current, src, scopeView as ScopeMode, activeGrade);
      }
      if (shuttleRate !== 0) {
        rafId = requestAnimationFrame(drawScopes);
      }
    };

    drawScopes();
    const settle = window.setTimeout(drawScopes, 140);
    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(settle);
    };
  }, [
    scopeView,
    activeGrade,
    activeV1Clip,
    playhead,
    shuttleRate,
    scopeRedrawTick,
    rightCollapsed,
    isFullScreen,
    videoRef,
    imageRef,
  ]);

  // Ensure a target clip exists when applying color/effect changes
  const ensureColorTarget = useCallback((): VideoClip | null => {
    if (gradingTargetV1) return gradingTargetV1;
    if (v1Clips.length > 0) return v1Clips[0];
    if (v2Clips.length > 0) return v2Clips[0];
    return null;
  }, [gradingTargetV1, v1Clips, v2Clips]);

  const handleLogTransformApply = (opt: InputLutOption) => {
    setInputLutId(opt.id);
    const target = ensureColorTarget();
    if (!target) return;
    if (opt.id === 'none') {
      onResetGrade(target.id);
      return;
    }
    onRecordHistory?.();
    onPatchV1Color(target.id, {
      ...DEFAULT_COLOR_GRADE,
      ...opt.gradePatch,
      lift: { ...DEFAULT_COLOR_GRADE.lift, ...(opt.gradePatch.lift ?? {}) },
      gamma: { ...DEFAULT_COLOR_GRADE.gamma, ...(opt.gradePatch.gamma ?? {}) },
      gain: { ...DEFAULT_COLOR_GRADE.gain, ...(opt.gradePatch.gain ?? {}) },
    });
  };

  // Search-filtered lists for the 4 dedicated left tabs
  const normalizedQuery = panelQuery.trim().toLowerCase();

  const filteredMediaBin = useMemo(() => {
    const byKind =
      mediaFilter === 'all'
        ? mediaBin
        : mediaBin.filter((a) => a.kind === mediaFilter);
    if (!normalizedQuery) return byKind;
    return byKind.filter((a) => a.name.toLowerCase().includes(normalizedQuery));
  }, [mediaBin, mediaFilter, normalizedQuery]);

  const filteredStockClips = useMemo(() => {
    if (mediaFilter !== 'all' && mediaFilter !== 'video') return [];
    const base = STOCK_4K_CLIPS.slice(0, 6);
    if (!normalizedQuery) return base;
    return base.filter(
      (c) =>
        c.title.toLowerCase().includes(normalizedQuery) ||
        c.category.toLowerCase().includes(normalizedQuery),
    );
  }, [mediaFilter, normalizedQuery]);

  const filteredLogTransforms = useMemo(() => {
    if (!normalizedQuery) return LOG_TO_REC709_TRANSFORMS;
    return LOG_TO_REC709_TRANSFORMS.filter(
      (t) =>
        t.label.toLowerCase().includes(normalizedQuery) ||
        t.category.toLowerCase().includes(normalizedQuery),
    );
  }, [normalizedQuery]);

  const filteredLuts = useMemo(() => {
    if (!normalizedQuery) return RESOLVE_LUT_CATALOG;
    return RESOLVE_LUT_CATALOG.filter(
      (l) =>
        l.name.toLowerCase().includes(normalizedQuery) ||
        l.category.toLowerCase().includes(normalizedQuery),
    );
  }, [normalizedQuery]);

  const selectedTitleClip = useMemo(() => {
    for (const k of selectedKeys) {
      if (k.startsWith('T1:')) {
        const id = k.slice(3);
        const found = t1Clips.find((c) => c.id === id);
        if (found) return found;
      }
    }
    return null;
  }, [selectedKeys, t1Clips]);

  // Real client-side engine badge
  const engineBadgeText = useMemo(() => {
    const gpuOrWasm = webGpuReady ? 'WebGPU Ready' : 'WASM Mode';
    const codecNote = webCodecsCaps?.supported ? 'WebCodecs' : isolated ? 'MT-WASM' : '16-bit float';
    return `${gpuOrWasm} • 16-bit float (${codecNote})`;
  }, [webGpuReady, webCodecsCaps, isolated]);

  // Actual clip metadata strip
  const clipMetadataText = useMemo(() => {
    const w = activeV1Asset?.width || deliver.width || 1920;
    const h = activeV1Asset?.height || deliver.height || 1080;
    const fps = activeV1Asset?.fps || deliver.fps || 30;
    const codec = activeV1Asset?.codec || (webCodecsCaps?.supported ? 'WebCodecs H.264' : 'Browser Media');
    const lutName =
      LOG_TO_REC709_TRANSFORMS.find((l) => l.id === inputLutId)?.label ??
      RESOLVE_LUT_CATALOG.find((l) => l.id === gradingTargetV1?.colorPresetId)?.name ??
      'Rec.709';
    return `${w}×${h} · ${fps} fps · ${codec} · ${lutName} · 16-bit float`;
  }, [activeV1Asset, deliver.width, deliver.height, deliver.fps, webCodecsCaps, inputLutId, gradingTargetV1]);

  // Timeline geometry helpers
  const pxPerSec = Math.max(24, zoom);
  const timelineDuration = Math.max(20, totalDuration + 6);
  const timelineCanvasWidth = Math.max(760, Math.round(timelineDuration * pxPerSec));
  const rulerStep = pxPerSec >= 60 ? 2 : 5;
  const rulerTicks = useMemo(() => {
    const ticks: number[] = [];
    for (let t = 0; t <= timelineDuration; t += rulerStep) {
      ticks.push(t);
    }
    return ticks;
  }, [timelineDuration, rulerStep]);

  // Collect snap points (playhead + clip boundaries)
  const collectSnapPoints = useCallback(
    (excludeId: string): number[] => {
      const pts: number[] = [0, playhead];
      const pushClip = (c: { id: string; start: number; duration: number }) => {
        if (c.id === excludeId) return;
        pts.push(c.start, Number((c.start + c.duration).toFixed(2)));
      };
      v1Clips.forEach(pushClip);
      v2Clips.forEach(pushClip);
      a1Clips.forEach(pushClip);
      a2Clips.forEach(pushClip);
      captionCues.forEach((cue) => {
        if (cue.id === excludeId) return;
        pts.push(cue.start, cue.end);
      });
      return pts;
    },
    [playhead, v1Clips, v2Clips, a1Clips, a2Clips, captionCues],
  );

  // Scrub playhead from ruler click/drag
  const scrubFromClientX = useCallback(
    (clientX: number) => {
      const scroller = timelineScrollRef.current;
      if (!scroller) return;
      const rect = scroller.getBoundingClientRect();
      const x = clientX - rect.left + scroller.scrollLeft;
      const nextTime = Math.max(0, Math.min(timelineDuration, x / pxPerSec));
      const t = Number(nextTime.toFixed(2));
      onSetPlayhead(t);
      // Keep Inspector selection synced to the visible clip under the playhead while scrubbing
      const hitV1 = v1Clips.find((c) => t >= c.start && t < c.start + c.duration);
      if (hitV1) {
        onSelectKeys([clipKey('V1', hitV1.id)]);
      } else {
        const hitV2 = v2Clips.find((c) => t >= c.start && t < c.start + c.duration);
        if (hitV2) onSelectKeys([clipKey('V2', hitV2.id)]);
      }
    },
    [onSetPlayhead, onSelectKeys, pxPerSec, timelineDuration, v1Clips, v2Clips],
  );

  // Trim handle dragging for any Video or Audio clip
  const startClipTrim = (
    e: ReactPointerEvent<HTMLDivElement>,
    storageTrack: TrackId,
    clip: { id: string; start: number; duration: number; sourceStart: number },
    side: 'left' | 'right',
    isLocked: boolean,
  ) => {
    e.stopPropagation();
    if (isLocked) return;
    onSelectKeys([clipKey(storageTrack, clip.id)]);
    const startX = e.clientX;
    const origStart = clip.start;
    const origDuration = clip.duration;
    const origSourceStart = clip.sourceStart;
    onStartClipEditHistory();
    let moved = false;

    const onMove = (ev: PointerEvent) => {
      const dt = (ev.clientX - startX) / pxPerSec;
      if (Math.abs(dt) < 0.02) return;
      moved = true;
      if (side === 'left') {
        const clamped = Math.max(-origStart, Math.min(origDuration - 0.3, dt));
        onUpdateClipTiming(
          storageTrack,
          clip.id,
          {
            start: Number((origStart + clamped).toFixed(2)),
            duration: Number((origDuration - clamped).toFixed(2)),
            sourceStart: Number(Math.max(0, origSourceStart + clamped).toFixed(2)),
          },
          'trim-left',
        );
      } else {
        const nextDur = Math.max(0.3, origDuration + dt);
        onUpdateClipTiming(
          storageTrack,
          clip.id,
          { duration: Number(nextDur.toFixed(2)) },
          'trim-right',
        );
      }
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      onFinishClipDrag(storageTrack, moved);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Smooth 2D dragging for Video clips (V1 <-> V2 <-> V3+) & Audio clips (A1 <-> A2 <-> A3+)
  const startClip2DDrag = (
    e: ReactPointerEvent<HTMLDivElement>,
    mediaType: 'video' | 'audio',
    sourceTrack: LaneId,
    storageTrack: TrackId,
    clip: { id: string; start: number; duration: number },
  ) => {
    if (e.button !== 0) return;
    if (timelineTool === 'blade') return;
    if (lockedTracks[sourceTrack]) return;
    e.stopPropagation();
    onSelectKeys([clipKey(storageTrack, clip.id)]);

    const startX = e.clientX;
    const startY = e.clientY;
    const origStart = clip.start;
    const snapPts = collectSnapPoints(clip.id);
    const snapThresholdSec = 8 / pxPerSec;

    let moved = false;
    let currentTrack: LaneId = sourceTrack;
    let pendingCreate: '__CREATE_VIDEO__' | '__CREATE_AUDIO__' | null = null;
    let latestStart = origStart;
    let historyCaptured = false;

    const resolveTargetTrack = (
      clientY: number,
    ): LaneId | '__CREATE_VIDEO__' | '__CREATE_AUDIO__' => {
      const container = timelineScrollRef.current;
      if (!container) return currentTrack;
      const laneEls = Array.from(
        container.querySelectorAll<HTMLElement>('[data-track-lane-id]'),
      );
      const compatible = laneEls.filter((el) => {
        const tid = el.dataset.trackLaneId ?? '';
        return mediaType === 'video' ? tid.startsWith('V') : tid.startsWith('A');
      });
      if (compatible.length === 0) return currentTrack;

      const rects = compatible.map((el) => ({
        id: el.dataset.trackLaneId as LaneId,
        rect: el.getBoundingClientRect(),
      }));

      // Auto-create compatible track when dragging above top video or below bottom audio
      if (mediaType === 'video') {
        const topRect = rects[0].rect;
        if (clientY < topRect.top - 8) {
          return '__CREATE_VIDEO__';
        }
      } else {
        const bottomRect = rects[rects.length - 1].rect;
        if (clientY > bottomRect.bottom + 8) {
          return '__CREATE_AUDIO__';
        }
      }

      // Match exact lane containing pointer Y, or clamp to nearest compatible lane
      for (const item of rects) {
        if (clientY >= item.rect.top && clientY <= item.rect.bottom) {
          return item.id;
        }
      }
      if (clientY < rects[0].rect.top) return rects[0].id;
      return rects[rects.length - 1].id;
    };

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const dy = ev.clientY - startY;
      if (!moved && Math.hypot(dx, dy) < 4) return;

      if (!historyCaptured) {
        onStartClipEditHistory();
        historyCaptured = true;
        setDraggingClipId(clip.id);
      }
      moved = true;

      // Horizontal time + optional magnet snap
      let nextStart = Math.max(0, origStart + dx / pxPerSec);
      let snappedAt: number | null = null;
      if (snapEnabled) {
        let bestDist = snapThresholdSec;
        for (const pt of snapPts) {
          const dStart = Math.abs(nextStart - pt);
          if (dStart < bestDist) {
            bestDist = dStart;
            nextStart = pt;
            snappedAt = pt;
          }
          const dEnd = Math.abs(nextStart + clip.duration - pt);
          if (dEnd < bestDist) {
            bestDist = dEnd;
            nextStart = Math.max(0, pt - clip.duration);
            snappedAt = pt;
          }
        }
      }
      latestStart = Number(Math.max(0, nextStart).toFixed(2));
      setSnapGuideTime(snappedAt);

      // Vertical compatible track resolution
      const target = resolveTargetTrack(ev.clientY);
      if (target === '__CREATE_VIDEO__' || target === '__CREATE_AUDIO__') {
        pendingCreate = target;
        setDragDropHint(target);
        // Still update horizontal position on current track while hovering create zone
        if (onMoveClip2D) {
          onMoveClip2D({
            mediaType,
            clipId: clip.id,
            targetTrack: currentTrack,
            newStart: latestStart,
          });
        }
      } else {
        pendingCreate = null;
        setDragDropHint(target !== sourceTrack ? target : null);
        if (!lockedTracks[target]) {
          currentTrack = target;
          if (onMoveClip2D) {
            onMoveClip2D({
              mediaType,
              clipId: clip.id,
              targetTrack: target,
              newStart: latestStart,
            });
          } else {
            onUpdateClipTiming(storageTrack, clip.id, { start: latestStart }, 'move');
          }
        }
      }
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      if (pendingCreate && onMoveClip2D) {
        onMoveClip2D({
          mediaType,
          clipId: clip.id,
          targetTrack: pendingCreate,
          newStart: latestStart,
        });
      }
      setSnapGuideTime(null);
      setDragDropHint(null);
      setDraggingClipId(null);
      if (historyCaptured) {
        onFinishClipDrag(storageTrack, moved);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Drag / trim subtitle blocks on SUB1 with single-step undo/redo
  const startSubtitleDrag = (
    e: ReactPointerEvent<HTMLDivElement>,
    cue: CaptionCue,
    mode: 'move' | 'trim-left' | 'trim-right',
  ) => {
    if (e.button !== 0 || lockedTracks.SUB1 || !onUpdateCaptionCue) return;
    e.stopPropagation();
    const startX = e.clientX;
    const origStart = cue.start;
    const origEnd = cue.end;
    const origDur = Math.max(0.3, origEnd - origStart);
    const snapPts = collectSnapPoints(cue.id);
    const snapThresholdSec = 8 / pxPerSec;

    let moved = false;
    let historyCaptured = false;

    const onMove = (ev: PointerEvent) => {
      const dt = (ev.clientX - startX) / pxPerSec;
      if (!moved && Math.abs(ev.clientX - startX) < 3) return;
      if (!historyCaptured) {
        onStartClipEditHistory();
        historyCaptured = true;
      }
      moved = true;

      if (mode === 'move') {
        let nextStart = Math.max(0, origStart + dt);
        let snappedAt: number | null = null;
        if (snapEnabled) {
          let bestDist = snapThresholdSec;
          for (const pt of snapPts) {
            if (Math.abs(nextStart - pt) < bestDist) {
              bestDist = Math.abs(nextStart - pt);
              nextStart = pt;
              snappedAt = pt;
            }
          }
        }
        setSnapGuideTime(snappedAt);
        const s = Number(nextStart.toFixed(2));
        onUpdateCaptionCue(cue.id, { start: s, end: Number((s + origDur).toFixed(2)) });
      } else if (mode === 'trim-left') {
        const nextStart = Number(Math.max(0, Math.min(origEnd - 0.3, origStart + dt)).toFixed(2));
        onUpdateCaptionCue(cue.id, { start: nextStart });
      } else {
        const nextEnd = Number(Math.max(origStart + 0.3, origEnd + dt).toFixed(2));
        onUpdateCaptionCue(cue.id, { end: nextEnd });
      }
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      setSnapGuideTime(null);
      if (historyCaptured) {
        onFinishClipDrag('T1', moved);
      }
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Helper to get clips belonging to a specific track lane
  const getVideoClipsForTrack = useCallback(
    (trackId: LaneId): VideoClip[] => {
      if (trackId === 'V1') return v1Clips;
      if (trackId === 'V2') return v2Clips.filter((c) => !c.lane || c.lane === 'V2');
      return v2Clips.filter((c) => c.lane === trackId);
    },
    [v1Clips, v2Clips],
  );

  const getAudioClipsForTrack = useCallback(
    (trackId: LaneId): AudioClip[] => {
      if (trackId === 'A1') return a1Clips.filter((c) => !c.lane || c.lane === 'A1');
      if (trackId === 'A2') return a2Clips.filter((c) => !c.lane || c.lane === 'A2');
      return a1Clips.filter((c) => c.lane === trackId);
    },
    [a1Clips, a2Clips],
  );

  // V2 overlay/text items shown on V2 alongside video overlays
  const v2NonVideoItems = useMemo(() => {
    const items: { id: string; key: string; label: string; start: number; duration: number }[] = [];
    o1Clips.forEach((c) =>
      items.push({ id: c.id, key: clipKey('O1', c.id), label: c.label, start: c.start, duration: c.duration }),
    );
    t1Clips.forEach((c) =>
      items.push({ id: c.id, key: clipKey('T1', c.id), label: c.text, start: c.start, duration: c.duration }),
    );
    return items;
  }, [o1Clips, t1Clips]);

  return (
    <div
      id="cut-desktop-pro-workspace"
      className={`cut-desk-root ${isFullScreen ? 'cut-desk-fullscreen' : ''}`}
      data-cut-layout="desktop-pro"
    >
      {/* Hidden .cube LUT file input */}
      <input
        ref={cubeInputRef}
        type="file"
        accept=".cube"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            onImportCubeFile(f);
            e.target.value = '';
          }
        }}
      />

      {/* Full Screen Minimal Floating Top-Left Pill */}
      {isFullScreen && (
        <div
          id="cut-desk-fullscreen-pill"
          className="cut-desk-fs-pill"
          role="toolbar"
          aria-label="Full screen controls"
        >
          <button
            id="cut-desk-exit-fullscreen-btn"
            type="button"
            className="cut-desk-fs-pill-btn"
            onClick={() => setIsFullScreen(false)}
          >
            <Minimize2 size={12} />
            <span>Exit Full Screen</span>
          </button>
          <button
            id="cut-desk-fs-home-btn"
            type="button"
            className="cut-desk-fs-pill-btn"
            onClick={handleHomeClick}
          >
            <Home size={12} />
            <span>Home</span>
          </button>
        </div>
      )}

      {/* ── TOP BAR ──────────────────────────────────────────────────────── */}
      <header className="cut-desk-topbar" aria-label="Gleedwave Cut Pro Header">
        {/* Left: Home + Title + Mode Tabs */}
        <div className="cut-desk-top-left">
          <button
            id="cut-desk-home-btn"
            type="button"
            className="cut-desk-home-btn"
            title="Return to Gleedwave Studio Home (/)"
            onClick={handleHomeClick}
          >
            <Home size={13} />
            <span>Studio Home</span>
          </button>

          <div className="cut-desk-brand">
            <GleedwaveEmblem size={18} />
            <span className="cut-desk-brand-title">Gleedwave Cut</span>
          </div>

          <nav className="cut-desk-mode-tabs" aria-label="Workspace Modes">
            {(
              [
                ['media', 'MEDIA'],
                ['color', 'VIDEO & COLOR'],
                ['timeline', 'TIMELINE'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                id={`cut-desk-mode-${id}`}
                type="button"
                className={`cut-desk-mode-tab ${modeTab === id ? 'active' : ''}`}
                onClick={() => handleModeTab(id)}
              >
                {label}
              </button>
            ))}
          </nav>
        </div>

        {/* Center: Before/After split-view toggle, Zoom selector, Undo/Redo */}
        <div className="cut-desk-top-center">
          <div className="cut-desk-seg-pill" role="group" aria-label="Before and After Split View">
            <button
              id="cut-desk-split-toggle"
              type="button"
              className={`cut-desk-seg-btn ${splitWipeEnabled ? 'active' : ''}`}
              title="Toggle Before / After Split Comparison"
              onClick={onToggleSplitWipe}
            >
              <SplitSquareHorizontal size={12} />
              <span>Before / After</span>
            </button>
          </div>

          <select
            id="cut-desk-zoom-select"
            className="cut-desk-select"
            aria-label="Viewer Zoom"
            value={viewerZoom}
            onChange={(e) => onChangeViewerZoom(e.target.value as ViewerZoomMode)}
          >
            <option value="fit">Fit</option>
            <option value="50">50%</option>
            <option value="100">100%</option>
            <option value="200">200%</option>
          </select>

          <button
            id="cut-desk-undo-btn"
            type="button"
            className="cut-desk-icon-btn"
            title="Undo (Ctrl+Z)"
            aria-label="Undo"
            disabled={!canUndo}
            onClick={onUndo}
          >
            <Undo2 size={14} />
          </button>
          <button
            id="cut-desk-redo-btn"
            type="button"
            className="cut-desk-icon-btn"
            title="Redo (Ctrl+Shift+Z)"
            aria-label="Redo"
            disabled={!canRedo}
            onClick={onRedo}
          >
            <Redo2 size={14} />
          </button>
        </div>

        {/* Right: Live Browser Engine Badge + Full Screen Toggle */}
        <div className="cut-desk-top-right">
          <div
            id="cut-desk-engine-badge"
            className="cut-desk-engine-badge cut-desk-mono"
            title={`Client-side browser pipeline · ${projectName}`}
          >
            <span className="cut-desk-engine-dot" aria-hidden="true" />
            <span>{engineBadgeText}</span>
          </div>

          <button
            id="cut-desk-fullscreen-btn"
            type="button"
            className="cut-desk-fs-btn"
            title="Toggle Full Screen (F)"
            aria-label="Toggle Full Screen"
            onClick={() => setIsFullScreen((v) => !v)}
          >
            {isFullScreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
            <span>Full Screen</span>
          </button>
        </div>
      </header>

      {/* ── MAIN DAVINCI TWO-TIER WORKSPACE (Top Tier + Full-Width Resizable Timeline Dock) ── */}
      <div ref={workspaceRootRef} className="cut-desk-workspace">
        <div className="cut-desk-top-tier">
          {/* ZONE 1: Far-Left Slim 40px Monochrome Icon Rail (#111114) */}
          <aside className="cut-desk-rail" aria-label="Left Tool Rail">
            <div className="cut-desk-rail-group" role="tablist" aria-label="Library Tabs">
              {(
                [
                  { id: 'media', label: 'Media', icon: Film },
                  { id: 'lut', label: 'LUT', icon: Sliders },
                  { id: 'effect', label: 'Effect', icon: Sparkles },
                ] as const
              ).map(({ id, label, icon: Icon }) => {
                const isActive = !leftCollapsed && leftTab === id;
                return (
                  <button
                    key={id}
                    id={`cut-desk-rail-${id}`}
                    data-testid={`left-rail-tab-${id}`}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    className={`cut-desk-rail-btn ${isActive ? 'active' : ''}`}
                    title={label}
                    aria-label={label}
                    onClick={() => {
                      setLeftTab(id);
                      setLeftCollapsed(false);
                      setPanelQuery('');
                    }}
                  >
                    <Icon size={15} />
                    <span className="cut-desk-rail-label">{label}</span>
                  </button>
                );
              })}
            </div>

            <div className="cut-desk-rail-group">
              <button
                id="cut-desk-tool-settings"
                type="button"
                className={`cut-desk-rail-btn ${settingsOpen ? 'active' : ''}`}
                title="Workspace Settings"
                aria-label="Workspace Settings"
                onClick={() => setSettingsOpen((v) => !v)}
              >
                <Settings size={14} />
              </button>
            </div>

            {settingsOpen && (
              <div className="cut-desk-settings-popover" role="menu">
                <button
                  type="button"
                  className="cut-desk-settings-item"
                  onClick={() => {
                    onToggleProxyMode();
                    setSettingsOpen(false);
                  }}
                >
                  <span>Proxy 720p Scrubbing</span>
                  <span className="cut-desk-mono">{proxyMode ? 'ON' : 'OFF'}</span>
                </button>
                <button
                  type="button"
                  className="cut-desk-settings-item"
                  onClick={() => {
                    onToggleSafeGuides();
                    setSettingsOpen(false);
                  }}
                >
                  <span>Safe Area Guides</span>
                  <span className="cut-desk-mono">{safeGuides ? 'ON' : 'OFF'}</span>
                </button>
                <button
                  type="button"
                  className="cut-desk-settings-item"
                  onClick={() => {
                    onToggleAutoReframe();
                    setSettingsOpen(false);
                  }}
                >
                  <span>Auto-Reframe</span>
                  <span className="cut-desk-mono">{autoReframe ? 'ON' : 'OFF'}</span>
                </button>
                <button
                  type="button"
                  className="cut-desk-settings-item"
                  onClick={() => {
                    onSaveProject();
                    setSettingsOpen(false);
                  }}
                >
                  <span>Save Project (.json)</span>
                  <Save size={12} />
                </button>
                <button
                  type="button"
                  className="cut-desk-settings-item"
                  onClick={() => {
                    onOpenProject();
                    setSettingsOpen(false);
                  }}
                >
                  <span>Open Project…</span>
                  <FolderOpen size={12} />
                </button>
                <button
                  type="button"
                  className="cut-desk-settings-item"
                  onClick={() => {
                    onOpenShortcuts();
                    setSettingsOpen(false);
                  }}
                >
                  <span>Keyboard Shortcuts</span>
                  <span className="cut-desk-mono">?</span>
                </button>
              </div>
            )}
          </aside>

          {/* ZONE 2: Resizable ~288px Full-Height Left Panel (Media | LUT | Effect | Text) */}
          {leftCollapsed ? (
            <button
              id="cut-desk-expand-left"
              type="button"
              className="cut-desk-sidebar-collapsed-tab"
              title="Expand Left Panel"
              aria-label="Expand Left Panel"
              onClick={() => setLeftCollapsed(false)}
            >
              <ChevronRight size={14} />
            </button>
          ) : (
            <>
              <aside
                className={`cut-desk-left-sidebar ${leftTab === 'effect' || leftTab === 'media' ? 'is-effects' : ''}`}
                data-testid={`left-panel-${leftTab}`}
                style={(() => {
                  const maxW =
                    typeof window !== 'undefined' && window.innerWidth <= 1340 ? 404 : 492;
                  const base =
                    leftTab === 'effect'
                      ? Math.min(maxW, Math.max(leftPanelWidth, 430))
                      : leftTab === 'media'
                        ? Math.min(maxW, Math.max(leftPanelWidth, 380))
                        : leftPanelWidth;
                  return { width: base, minWidth: base, maxWidth: base };
                })()}
                aria-label={`${leftTab.toUpperCase()} Panel`}
              >
                {/* Resolve 21 Top Toggle Strip: Media Pool | Effects | Index | Sound Library */}
                <div className="r21-left-top-strip" role="tablist" data-testid="left-top-toggle-strip">
                  {(
                    [
                      ['media', 'Media Pool', Film],
                      ['effect', 'Effects', Sparkles],
                      ['index', 'Index', List],
                      ['sound', 'Sound Library', Music],
                    ] as const
                  ).map(([id, label, Icon]) => (
                    <button
                      key={id}
                      type="button"
                      role="tab"
                      data-testid={`left-top-tab-${id}`}
                      aria-selected={leftTab === id}
                      className={`r21-left-top-tab ${leftTab === id ? 'active' : ''}`}
                      onClick={() => {
                        setLeftTab(id);
                        setPanelQuery('');
                      }}
                    >
                      <Icon size={11} />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>

                {/* TAB 1: MEDIA POOL (Bins Sidebar + 3-Column Thumbnail Grid — Picture 1) */}
                {leftTab === 'media' && (
                  <div className="r21-media-pool" data-testid="resolve-media-pool">
                    <div className="r21-pool-toolbar">
                      <span className="r21-pool-bin-title">
                        {activeBin === 'master'
                          ? 'Master'
                          : activeBin === 'keywords'
                            ? 'Keywords'
                            : 'Collections'}
                      </span>
                      <div className="r21-pool-toolbar-right">
                        <div className="r21-pool-search">
                          <Search size={10} />
                          <input
                            type="text"
                            placeholder="Search…"
                            value={panelQuery}
                            onChange={(e) => setPanelQuery(e.target.value)}
                          />
                        </div>
                        <button
                          id="cut-desk-import-btn"
                          type="button"
                          className="cut-desk-mini-btn"
                          title="Import local video, image, or audio"
                          onClick={onTriggerImport}
                        >
                          <Upload size={10} /> Import
                        </button>
                        <button
                          type="button"
                          className="cut-desk-tl-mini-icon-btn"
                          title="Stock Photos"
                          onClick={onOpenStockPhotos}
                        >
                          <Plus size={11} />
                        </button>
                      </div>
                    </div>

                    <div className="r21-pool-body">
                      {/* Left Bins & Smart Bins Sidebar */}
                      <div className="r21-bins-sidebar" data-testid="media-pool-bins">
                        <div className="r21-bins-head">
                          <span>Bins</span>
                          <button
                            type="button"
                            className="r21-bins-plus"
                            title="Import media into Master bin"
                            onClick={onTriggerImport}
                          >
                            <Plus size={11} />
                          </button>
                        </div>
                        <div className="r21-bins-list">
                          <button
                            type="button"
                            className={`r21-bin-row ${activeBin === 'master' ? 'active' : ''}`}
                            onClick={() => {
                              setActiveBin('master');
                              setMediaFilter('all');
                            }}
                          >
                            <Folder size={11} />
                            <span>Master</span>
                          </button>
                        </div>

                        <div className="r21-smart-bins">
                          <div className="r21-bins-head">
                            <span>Smart Bins</span>
                            <Plus size={10} style={{ opacity: 0.45 }} />
                          </div>
                          <button
                            type="button"
                            className={`r21-bin-row ${activeBin === 'keywords' ? 'active' : ''}`}
                            onClick={() => {
                              setActiveBin('keywords');
                              setMediaFilter('video');
                            }}
                          >
                            <span>Keywords</span>
                          </button>
                          <button
                            type="button"
                            className={`r21-bin-row ${activeBin === 'collections' ? 'active' : ''}`}
                            onClick={() => {
                              setActiveBin('collections');
                              setMediaFilter('all');
                            }}
                          >
                            <ChevronRight size={10} />
                            <span>Collections</span>
                          </button>
                        </div>
                      </div>

                      {/* Right 3-Column Thumbnail Grid */}
                      <div className="r21-media-grid-scroll">
                        <div className="r21-media-grid" data-testid="media-pool-3col-grid">
                          {filteredMediaBin.map((asset) => {
                            const isActive = activeV1Asset?.id === asset.id;
                            const isAudio = asset.kind === 'audio';
                            const thumb =
                              asset.thumbnails?.[0] || (asset.kind === 'image' ? asset.url : '');
                            return (
                              <div
                                key={asset.id}
                                role="button"
                                tabIndex={0}
                                draggable
                                data-testid={`media-card-${asset.kind}-${asset.id}`}
                                data-media-kind={asset.kind}
                                className={`r21-media-tile ${isActive ? 'active' : ''}`}
                                onDragStart={(e) => {
                                  e.dataTransfer.effectAllowed = 'copy';
                                  e.dataTransfer.setData('application/x-gleedwave-media', asset.id);
                                  e.dataTransfer.setData('text/plain', asset.id);
                                }}
                                onClick={() => {
                                  if (isAudio) {
                                    const existingA1 = a1Clips.find((c) => c.mediaId === asset.id);
                                    const existingA2 = !existingA1
                                      ? a2Clips.find((c) => c.mediaId === asset.id)
                                      : undefined;
                                    if (existingA1) {
                                      onSelectKeys([clipKey('A1', existingA1.id)]);
                                      onSetPlayhead(Number((existingA1.start + 0.05).toFixed(2)));
                                      setInspectorTab('audio');
                                    } else if (existingA2) {
                                      onSelectKeys([clipKey('A2', existingA2.id)]);
                                      onSetPlayhead(Number((existingA2.start + 0.05).toFixed(2)));
                                      setInspectorTab('audio');
                                    } else {
                                      onAddAssetToTimeline(asset, 'A1');
                                    }
                                    return;
                                  }
                                  const existingV1 = v1Clips.find((c) => c.mediaId === asset.id);
                                  const existingV2 = !existingV1
                                    ? v2Clips.find((c) => c.mediaId === asset.id)
                                    : undefined;
                                  if (existingV1) {
                                    onSelectKeys([clipKey('V1', existingV1.id)]);
                                    onSetPlayhead(Number((existingV1.start + 0.05).toFixed(2)));
                                  } else if (existingV2) {
                                    onSelectKeys([clipKey('V2', existingV2.id)]);
                                    onSetPlayhead(Number((existingV2.start + 0.05).toFixed(2)));
                                  } else {
                                    onAddAssetToTimeline(asset, 'V1');
                                  }
                                }}
                                onKeyDown={(e) => {
                                  if (e.key === 'Enter' || e.key === ' ') {
                                    e.preventDefault();
                                    onAddAssetToTimeline(asset, isAudio ? 'A1' : 'V1');
                                  }
                                }}
                              >
                                <div className="r21-media-tile-thumb">
                                  {thumb ? (
                                    <img src={thumb} alt={asset.name} draggable={false} />
                                  ) : (
                                    <div className={`r21-media-tile-fallback ${isAudio ? 'audio' : ''}`}>
                                      {isAudio ? <Music size={16} /> : <Film size={16} />}
                                    </div>
                                  )}
                                  <span className="r21-media-tile-badge">
                                    {isAudio ? <Music size={9} /> : <Film size={9} />}
                                  </span>
                                  <span
                                    className={`r21-media-tile-strip ${isAudio ? 'audio' : 'video'}`}
                                  />
                                </div>
                                <span className="r21-media-tile-name" title={asset.name}>
                                  {asset.name}
                                </span>
                              </div>
                            );
                          })}

                          {filteredStockClips.map((clip) => {
                            const isLoading = loadingStockId === clip.id;
                            const matchedBin = mediaBin.find((m) => m.name.includes(clip.title));
                            const isActive = Boolean(matchedBin && activeV1Asset?.id === matchedBin.id);
                            return (
                              <button
                                key={clip.id}
                                id={`cut-desk-r2-clip-${clip.id}`}
                                type="button"
                                className={`r21-media-tile ${isActive ? 'active' : ''}`}
                                onClick={() => onAddStockClip(clip)}
                              >
                                <div className="r21-media-tile-thumb">
                                  <img
                                    src={clip.posterUrl}
                                    alt={clip.title}
                                    crossOrigin="anonymous"
                                    loading="lazy"
                                  />
                                  <span className="r21-media-tile-badge">
                                    <Film size={9} />
                                  </span>
                                  <span className="r21-media-tile-strip video" />
                                </div>
                                <span className="r21-media-tile-name" title={clip.title}>
                                  {isLoading ? 'Loading…' : clip.title}
                                </span>
                              </button>
                            );
                          })}

                          {/* Active Timeline 1 Badge Card */}
                          <div
                            className="r21-media-tile timeline-card"
                            title="Active Timeline 1"
                            onClick={() => setTimelineCollapsed(false)}
                          >
                            <div className="r21-media-tile-thumb">
                              <div className="r21-media-tile-fallback timeline">
                                <Layers size={15} />
                              </div>
                              <span className="r21-timeline-corner-check" title="Active Timeline">
                                ✓
                              </span>
                            </div>
                            <span className="r21-media-tile-name">Timeline 1</span>
                          </div>
                        </div>
                      </div>
                    </div>

                    <div className="cut-desk-pool-foot cut-desk-mono">
                      <span>{filteredMediaBin.length + filteredStockClips.length} Clips · 1 Timeline</span>
                    </div>
                  </div>
                )}

                {/* TAB 2: LUTs ONLY (Log-to-Rec.709 + Creative .cube LUTs & Film Looks) */}
                {leftTab === 'lut' && (
                  <div className="cut-desk-tab-pane">
                    <div className="cut-desk-section-head">
                      <span className="cut-desk-section-title">
                        <Sliders size={12} /> LUTs &amp; Film Looks
                      </span>
                      <div className="cut-desk-section-actions">
                        <button
                          type="button"
                          className="cut-desk-mini-btn"
                          title="Import custom .cube LUT file"
                          onClick={() => cubeInputRef.current?.click()}
                        >
                          <Upload size={11} /> .cube
                        </button>
                        <button
                          type="button"
                          className="cut-desk-mini-btn"
                          title="Reset LUT"
                          onClick={() => {
                            const target = ensureColorTarget();
                            if (target) onResetGrade(target.id);
                            setInputLutId('none');
                          }}
                        >
                          <RotateCcw size={10} />
                        </button>
                        <button
                          type="button"
                          className="cut-desk-mini-btn"
                          title="Collapse Panel"
                          aria-label="Collapse Left Panel"
                          onClick={() => setLeftCollapsed(true)}
                        >
                          <ChevronLeft size={12} />
                        </button>
                      </div>
                    </div>

                    <div className="cut-desk-preset-search-wrap">
                      <Search size={12} className="cut-desk-preset-search-icon" />
                      <input
                        type="text"
                        className="cut-desk-preset-search"
                        placeholder="Search .cube LUTs & Log transforms…"
                        value={panelQuery}
                        onChange={(e) => setPanelQuery(e.target.value)}
                      />
                    </div>

                    <div className="cut-desk-preset-list">
                      {filteredLogTransforms.length > 0 && (
                        <>
                          <div className="cut-desk-group-label">Log → Rec.709 Transforms</div>
                          {filteredLogTransforms.map((opt) => (
                            <button
                              key={opt.id}
                              type="button"
                              className={`cut-desk-preset-row ${inputLutId === opt.id ? 'active' : ''}`}
                              onClick={() => handleLogTransformApply(opt)}
                            >
                              <span>{opt.label}</span>
                              <span className="cut-desk-preset-tag">Log</span>
                            </button>
                          ))}
                        </>
                      )}

                      {filteredLuts.length > 0 && (
                        <>
                          <div className="cut-desk-group-label">Creative .cube LUTs &amp; Film Looks</div>
                          {filteredLuts.map((lut) => {
                            const isActive = gradingTargetV1?.colorPresetId === lut.id;
                            return (
                              <button
                                key={lut.id}
                                type="button"
                                className={`cut-desk-preset-row ${isActive ? 'active' : ''}`}
                                onClick={() => {
                                  setInputLutId(lut.id);
                                  onApplyLutPreset(lut);
                                }}
                              >
                                <span>{lut.name}</span>
                                <span className="cut-desk-preset-tag">{lut.category}</span>
                              </button>
                            );
                          })}
                        </>
                      )}
                    </div>
                  </div>
                )}

                {/* TAB 3: EFFECT (DaVinci Resolve–style Two-Pane Effects Library incl. Toolbox -> Titles) */}
                {leftTab === 'effect' && (
                  <EffectsLibraryPanel
                    gradingTargetV1={gradingTargetV1}
                    selectedAudioClip={selectedAudio?.clip ?? a1Clips[0] ?? a2Clips[0] ?? null}
                    audioTransitions={AUDIO_TRANSITION_PRESETS}
                    speedPresets={SPEED_PRESETS}
                    requestedCategory={requestedFxCategory}
                    onCollapsePanel={() => setLeftCollapsed(true)}
                    onToggleEffect={(effectId) => {
                      const target = ensureColorTarget();
                      if (target && onApplyEffectToClip) {
                        onApplyEffectToClip(target.track, target.id, effectId);
                        setRightCollapsed(false);
                        setInspectorTab('effects');
                      } else {
                        onToggleEffect?.(effectId);
                      }
                    }}
                    onApplyTransition={(kind, duration) => {
                      const target = ensureColorTarget();
                      if (!target) return;
                      const isActive = target.transitionIn === kind;
                      if (onApplyTransitionToClip) {
                        onApplyTransitionToClip(
                          target.track,
                          target.id,
                          isActive ? 'none' : kind,
                          isActive ? 0 : duration,
                        );
                      } else {
                        onPatchV1(
                          target.id,
                          isActive
                            ? { transitionIn: 'none', transitionDuration: 0 }
                            : { transitionIn: kind, transitionDuration: duration },
                          true,
                        );
                      }
                    }}
                    onApplyAudioTransition={(patch, label) => {
                      onApplyAudioTransition?.(patch, label);
                    }}
                    onApplyAudioFx={(preset) => {
                      const targetAudio =
                        selectedAudio ??
                        (a1Clips[0] ? { track: 'A1' as const, clip: a1Clips[0] } : null) ??
                        (a2Clips[0] ? { track: 'A2' as const, clip: a2Clips[0] } : null);
                      if (targetAudio && onApplyAudioEffectToClip) {
                        onApplyAudioEffectToClip(targetAudio.track, targetAudio.clip.id, preset);
                        setRightCollapsed(false);
                        setInspectorTab('audio');
                      } else if (targetAudio && onPatchAudio) {
                        onPatchAudio(targetAudio.track, targetAudio.clip.id, preset.clipPatch, true);
                        if (preset.channelPatch) {
                          onUpdateChannel(targetAudio.track, preset.channelPatch);
                        }
                        setRightCollapsed(false);
                        setInspectorTab('audio');
                      }
                    }}
                    onApplyFilter={(grade, label) => {
                      const target = ensureColorTarget();
                      if (!target) return;
                      if (onApplyFilterToClip) {
                        onApplyFilterToClip(target.track, target.id, grade, label);
                      } else {
                        onRecordHistory?.();
                        onPatchV1Color(target.id, grade, false);
                      }
                      setRightCollapsed(false);
                      setInspectorTab('image');
                    }}
                    onApplySpeedPreset={(speed) => {
                      const target = ensureColorTarget();
                      if (target) {
                        onPatchV1(
                          target.id,
                          {
                            speed,
                            speedRampPreset: 'constant',
                            speedRampPoints: undefined,
                          },
                          true,
                        );
                      }
                    }}
                    onAddTitlePreset={(clip, label) => {
                      onAddTitlePreset?.(clip, label);
                      setRightCollapsed(false);
                      setInspectorTab('video');
                    }}
                    onAddOverlayPreset={(preset) => {
                      const fallback = OVERLAY_ELEMENT_PRESETS[0];
                      onAddOverlayPreset({ ...fallback, ...preset } as (typeof OVERLAY_ELEMENT_PRESETS)[number]);
                    }}
                  />
                )}

                {/* TAB 4: EDIT INDEX (Timeline Clips, Titles, Markers & Subtitles) */}
                {leftTab === 'index' && (
                  <div className="cut-desk-tab-pane" data-testid="resolve-edit-index">
                    <div className="cut-desk-section-head">
                      <span className="cut-desk-section-title">
                        <List size={12} /> Edit Index
                      </span>
                      <div className="cut-desk-section-actions">
                        <button
                          type="button"
                          className="cut-desk-mini-btn"
                          onClick={() => onAddCaptionCue?.()}
                          title="Add Subtitle Cue"
                        >
                          <Plus size={10} /> Sub
                        </button>
                        {onAutoGenerateCaptions && (
                          <button
                            type="button"
                            className="cut-desk-mini-btn"
                            disabled={subGenState.running}
                            onClick={() => void handleRunAutoSubtitles()}
                            title="Auto-Generate Subtitles"
                          >
                            <Sparkles size={10} /> {subGenState.running ? 'Gen…' : 'Auto'}
                          </button>
                        )}
                        {captionCues.length > 0 && onExportSrt && (
                          <button
                            type="button"
                            className="cut-desk-mini-btn"
                            onClick={onExportSrt}
                            title="Export .SRT"
                          >
                            .SRT
                          </button>
                        )}
                      </div>
                    </div>
                    {subEmptyAudioWarning && (
                      <div className="cut-desk-sub-warning" style={{ margin: '0 8px 6px' }}>
                        {subEmptyAudioWarning}
                      </div>
                    )}
                    <div className="cut-desk-preset-list">
                      <div className="cut-desk-group-label">
                        Timeline Clips ({v1Clips.length + v2Clips.length + a1Clips.length + a2Clips.length + t1Clips.length})
                      </div>
                      {[
                        ...v1Clips.map((c) => ({ key: clipKey('V1', c.id), track: 'V1', name: c.name, start: c.start })),
                        ...v2Clips.map((c) => ({ key: clipKey('V2', c.id), track: c.lane ?? 'V2', name: c.name, start: c.start })),
                        ...t1Clips.map((c) => ({ key: clipKey('T1', c.id), track: 'T1', name: c.text.slice(0, 28), start: c.start })),
                        ...a1Clips.map((c) => ({ key: clipKey('A1', c.id), track: 'A1', name: c.name, start: c.start })),
                        ...a2Clips.map((c) => ({ key: clipKey('A2', c.id), track: 'A2', name: c.name, start: c.start })),
                      ].map((row) => (
                        <button
                          key={row.key}
                          type="button"
                          className={`cut-desk-preset-row ${selectedKeys.includes(row.key) ? 'active' : ''}`}
                          onClick={() => {
                            onSelectKeys([row.key]);
                            onSetPlayhead(Number((row.start + 0.05).toFixed(2)));
                            if (row.track.startsWith('A')) setInspectorTab('audio');
                            else setInspectorTab('video');
                          }}
                        >
                          <span>
                            <strong style={{ opacity: 0.7, marginRight: 6 }}>{row.track}</strong>
                            {row.name}
                          </span>
                          <span className="cut-desk-preset-tag cut-desk-mono">
                            {fmtResolveTimecode(row.start)}
                          </span>
                        </button>
                      ))}
                      {markers.length > 0 && (
                        <>
                          <div className="cut-desk-group-label">Markers ({markers.length})</div>
                          {markers.map((mk) => (
                            <button
                              key={mk.id}
                              type="button"
                              className="cut-desk-preset-row"
                              onClick={() => onSetPlayhead(mk.time)}
                            >
                              <span>{mk.label}</span>
                              <span className="cut-desk-preset-tag cut-desk-mono">
                                {fmtResolveTimecode(mk.time)}
                              </span>
                            </button>
                          ))}
                        </>
                      )}
                      {captionCues.length > 0 && (
                        <>
                          <div className="cut-desk-group-label">Subtitles ({captionCues.length})</div>
                          {captionCues.map((cue) => (
                            <div
                              key={cue.id}
                              className={`cut-desk-sub-cue-card ${selectedCueId === cue.id ? 'active' : ''}`}
                              onClick={() => {
                                setSelectedCueId(cue.id);
                                onSetPlayhead(Number((cue.start + 0.05).toFixed(2)));
                              }}
                            >
                              <div className="cut-desk-sub-cue-top">
                                <span className="cut-desk-mono" style={{ fontSize: 10 }}>
                                  {fmtResolveTimecode(cue.start)}
                                </span>
                                <button
                                  type="button"
                                  className="cut-desk-tl-mini-icon-btn"
                                  title="Delete subtitle"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onDeleteCaptionCue?.(cue.id);
                                  }}
                                >
                                  <Trash2 size={10} />
                                </button>
                              </div>
                              <textarea
                                rows={2}
                                className="cut-desk-sub-text-input"
                                value={cue.text}
                                onChange={(e) =>
                                  onUpdateCaptionCue?.(cue.id, { text: e.target.value })
                                }
                              />
                            </div>
                          ))}
                        </>
                      )}
                    </div>
                  </div>
                )}

                {/* TAB 5: SOUND LIBRARY (Audio FX Presets & Audio Media) */}
                {leftTab === 'sound' && (
                  <div className="cut-desk-tab-pane" data-testid="resolve-sound-library">
                    <div className="cut-desk-section-head">
                      <span className="cut-desk-section-title">
                        <Music size={12} /> Sound Library
                      </span>
                      <button
                        type="button"
                        className="cut-desk-mini-btn"
                        onClick={onTriggerImport}
                      >
                        <Upload size={10} /> Import Audio
                      </button>
                    </div>
                    <div className="cut-desk-preset-list">
                      <div className="cut-desk-group-label">Audio FX Presets</div>
                      {AUDIO_FX_CATALOG.map((afx) => (
                        <button
                          key={afx.id}
                          type="button"
                          className="cut-desk-preset-row"
                          onClick={() => {
                            const targetAudio =
                              selectedAudio ??
                              (a1Clips[0] ? { track: 'A1' as const, clip: a1Clips[0] } : null) ??
                              (a2Clips[0] ? { track: 'A2' as const, clip: a2Clips[0] } : null);
                            if (targetAudio && onApplyAudioEffectToClip) {
                              onApplyAudioEffectToClip(targetAudio.track, targetAudio.clip.id, afx);
                              setRightCollapsed(false);
                              setInspectorTab('audio');
                            }
                          }}
                        >
                          <span>{afx.label}</span>
                          <span className="cut-desk-preset-tag">{afx.category}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </aside>

              {/* Left Panel Resize Handle */}
              <div
                className="cut-desk-v-splitter"
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize left panel"
                onPointerDown={startLeftPanelResize}
              />
            </>
          )}

          {/* ZONE 3: Center Program Viewer */}
          <section className="cut-desk-viewer-zone" aria-label="Program Viewer">
            {!isFullScreen && (
              <div className="cut-desk-viewer-subbar">
                <span>
                  {splitWipeEnabled
                    ? 'SPLIT COMPARE · Raw Source (Left) vs Graded / LUT (Right)'
                    : 'PROGRAM VIEWER · Real-Time Client-Side Pipeline'}
                </span>
                <span className="cut-desk-mono">
                  {safeGuides ? 'Safe Guides ON' : '16:9 Rec.709'} · Zoom:{' '}
                  {viewerZoom === 'fit' ? 'Fit' : `${viewerZoom}%`}
                </span>
              </div>
            )}

            <div className="cut-desk-viewer-stage">{viewerNode}</div>

            {!isFullScreen && (
              <>
                <div className="cut-desk-viewer-meta cut-desk-mono">
                  <span>{clipMetadataText}</span>
                  <span>{statusMessage || 'Ready · Zero Server GPU'}</span>
                </div>

                {/* Transport Bar */}
                <div className="cut-desk-transport-bar" aria-label="Transport Controls">
                  <div className="cut-desk-tc-group">
                    <span className="cut-desk-tc-main cut-desk-mono">
                      {fmtTimecode(playhead)}
                    </span>
                    <span className="cut-desk-tc-sub cut-desk-mono">
                      In: {inPoint !== null ? fmtTimecode(inPoint) : '--:--:--:--'} | Out:{' '}
                      {outPoint !== null ? fmtTimecode(outPoint) : '--:--:--:--'} | Dur:{' '}
                      {fmtTimecode(totalDuration)}
                    </span>
                  </div>

                  <div className="cut-desk-transport-controls">
                    <button
                      id="cut-desk-skip-back"
                      type="button"
                      className="cut-desk-icon-btn"
                      title="Previous Cut / Start"
                      aria-label="Skip Back"
                      onClick={onPrevCut}
                    >
                      <SkipBack size={14} />
                    </button>
                    <button
                      id="cut-desk-play-btn"
                      type="button"
                      className="cut-desk-play-btn"
                      title={shuttleRate !== 0 ? 'Pause (Space)' : 'Play (Space)'}
                      aria-label={shuttleRate !== 0 ? 'Pause' : 'Play'}
                      onClick={onTogglePlay}
                    >
                      {shuttleRate !== 0 ? (
                        <Pause size={15} fill="currentColor" />
                      ) : (
                        <Play size={15} fill="currentColor" style={{ marginLeft: 1 }} />
                      )}
                    </button>
                    <button
                      id="cut-desk-skip-fwd"
                      type="button"
                      className="cut-desk-icon-btn"
                      title="Next Cut / End"
                      aria-label="Skip Forward"
                      onClick={onNextCut}
                    >
                      <SkipForward size={14} />
                    </button>
                    <button
                      id="cut-desk-loop-btn"
                      type="button"
                      className={`cut-desk-icon-btn ${loopPlayback ? 'active' : ''}`}
                      title="Loop Playback"
                      aria-label="Loop Playback"
                      onClick={onToggleLoop}
                    >
                      <Repeat size={13} />
                    </button>
                  </div>

                  <div className="cut-desk-transport-right">
                    <button
                      type="button"
                      className="cut-desk-mini-btn cut-desk-mono"
                      title="Mark In (I)"
                      onClick={onSetInPoint}
                    >
                      [ In
                    </button>
                    <button
                      type="button"
                      className="cut-desk-mini-btn cut-desk-mono"
                      title="Mark Out (O)"
                      onClick={onSetOutPoint}
                    >
                      Out ]
                    </button>
                  </div>
                </div>
              </>
            )}
          </section>

        {/* ZONE 4: Right Inspector (~300px, Collapsible — Tabbed) */}
        {rightCollapsed ? (
          <button
            id="cut-desk-expand-right"
            type="button"
            className="cut-desk-sidebar-collapsed-tab"
            style={{ borderRight: 'none', borderLeft: '1px solid var(--desk-border)' }}
            title="Expand Scopes & Inspector"
            aria-label="Expand Right Inspector"
            onClick={() => setRightCollapsed(false)}
          >
            <ChevronLeft size={14} />
          </button>
        ) : (
          <>
            {/* Right Panel Resize Handle */}
            <div
              className="cut-desk-v-splitter"
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize right inspector"
              onPointerDown={startRightPanelResize}
            />
            <aside
              className="cut-desk-inspector r21-inspector"
              data-testid="resolve-right-inspector"
              style={{ width: rightPanelWidth, minWidth: rightPanelWidth, maxWidth: rightPanelWidth }}
              aria-label="Inspector"
            >
              {/* Top Utility Header Strip: Quick Export | Mixer | Metadata | Inspector */}
              <div className="r21-insp-util-bar" data-testid="inspector-utility-bar">
                <button
                  type="button"
                  className={`r21-insp-util-btn ${rightUtilityTab === 'quick-export' ? 'active' : ''}`}
                  data-testid="insp-util-export"
                  onClick={() => {
                    setRightUtilityTab('quick-export');
                    setInspectorTab('export');
                  }}
                >
                  <Upload size={11} />
                  <span>Quick Export</span>
                </button>
                <button
                  type="button"
                  className={`r21-insp-util-btn ${mixerVisible ? 'active' : ''}`}
                  data-testid="insp-util-mixer"
                  aria-pressed={mixerVisible}
                  onClick={() => setMixerVisible((v) => !v)}
                >
                  <Sliders size={11} />
                  <span>Mixer</span>
                </button>
                <button
                  type="button"
                  className={`r21-insp-util-btn ${rightUtilityTab === 'metadata' ? 'active' : ''}`}
                  data-testid="insp-util-metadata"
                  onClick={() => {
                    setRightUtilityTab('metadata');
                    setInspectorTab('file');
                  }}
                >
                  <FileText size={11} />
                  <span>Metadata</span>
                </button>
                <button
                  type="button"
                  className={`r21-insp-util-btn ${rightUtilityTab === 'inspector' ? 'active' : ''}`}
                  data-testid="insp-util-inspector"
                  onClick={() => {
                    setRightUtilityTab('inspector');
                    if (inspectorTab === 'export') setInspectorTab(selectedAudio ? 'audio' : 'video');
                  }}
                >
                  <SlidersHorizontal size={11} />
                  <span>Inspector</span>
                </button>
              </div>

              {/* Selected Clip Title Header */}
              {(() => {
                const clipHeaderName = selectedTitleClip
                  ? `Title - ${selectedTitleClip.text.split('\n')[0].slice(0, 26)}`
                  : selectedAudio
                    ? selectedAudio.clip.name
                    : gradingTargetV1
                      ? gradingTargetV1.name
                      : 'No Clip Selected';
                const isAudioOnly = Boolean(selectedAudio && !selectedTitleClip);
                const isTitleSel = Boolean(selectedTitleClip);
                const hasVideo = Boolean(gradingTargetV1 && !isAudioOnly);

                const primaryTabs: Array<{
                  id: DesktopInspectorTab;
                  label: string;
                  icon: typeof Film;
                  disabled: boolean;
                }> = [
                  { id: 'video', label: 'Video', icon: Film, disabled: isAudioOnly },
                  { id: 'audio', label: 'Audio', icon: Music, disabled: isTitleSel },
                  { id: 'effects', label: 'Effects', icon: Sparkles, disabled: false },
                  { id: 'transition', label: 'Transition', icon: Wand2, disabled: isAudioOnly },
                  { id: 'image', label: 'Image', icon: ImageIcon, disabled: !hasVideo },
                  { id: 'file', label: 'File', icon: FileText, disabled: false },
                ];

                const isTabActive = (id: DesktopInspectorTab) =>
                  inspectorTab === id ||
                  (id === 'image' && (inspectorTab === 'color' || inspectorTab === 'masks'));

                return (
                  <>
                    <div className="r21-insp-clip-bar" data-testid="inspector-clip-header">
                      <span className="r21-insp-clip-title" title={clipHeaderName}>
                        {clipHeaderName}
                      </span>
                      <button
                        id="cut-desk-collapse-right"
                        type="button"
                        className="cut-desk-tl-mini-icon-btn"
                        title="Collapse Inspector"
                        aria-label="Collapse Right Inspector"
                        onClick={() => setRightCollapsed(true)}
                      >
                        <ChevronRight size={12} />
                      </button>
                    </div>

                    {/* Primary Horizontal Icon Tab Bar with Red Active Underline */}
                    <div
                      className="r21-insp-primary-tabs"
                      role="tablist"
                      aria-label="Inspector Tabs"
                      data-testid="inspector-primary-tabs"
                    >
                      {primaryTabs.map(({ id, label, icon: Icon, disabled }) => {
                        const active = isTabActive(id);
                        return (
                          <button
                            key={id}
                            id={`cut-desk-insp-tab-${id}`}
                            data-testid={`inspector-tab-${id}`}
                            type="button"
                            role="tab"
                            disabled={disabled}
                            aria-selected={active}
                            className={`r21-insp-primary-tab ${active ? 'active' : ''}`}
                            onClick={() => {
                              setRightUtilityTab('inspector');
                              setInspectorTab(id);
                            }}
                          >
                            <Icon size={13} />
                            <span>{label}</span>
                          </button>
                        );
                      })}
                    </div>
                  </>
                );
              })()}

              {/* Tab Body (overflow-x: hidden, overflow-y: auto) */}
              <div className="cut-desk-insp-scroll r21-insp-scroll">
                {/* Video Scopes shown when in Image / Color tab */}
                {(inspectorTab === 'image' || inspectorTab === 'color') && (
                  <div className="cut-desk-scopes-box" style={{ marginBottom: 6 }}>
                    <div className="cut-desk-scopes-head">
                      <span className="cut-desk-section-title">Video Scopes</span>
                      <div className="cut-desk-scope-pills" role="group" aria-label="Scope Mode">
                        {(
                          [
                            ['parade', 'Parade'],
                            ['waveform', 'Wave'],
                            ['vectorscope', 'Vec'],
                            ['all', 'All'],
                          ] as const
                        ).map(([id, label]) => (
                          <button
                            key={id}
                            id={`cut-desk-scope-${id}`}
                            type="button"
                            className={`cut-desk-scope-pill ${scopeView === id ? 'active' : ''}`}
                            onClick={() => setScopeView(id)}
                          >
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                    {scopeView === 'all' ? (
                      <div className="cut-desk-scopes-grid all">
                        <div className="cut-desk-scope-canvas-wrap">
                          <canvas ref={paradeCanvasRef} width={96} height={76} className="cut-desk-scope-canvas" />
                          <span className="cut-desk-scope-tag">RGB</span>
                        </div>
                        <div className="cut-desk-scope-canvas-wrap">
                          <canvas ref={waveformCanvasRef} width={96} height={76} className="cut-desk-scope-canvas" />
                          <span className="cut-desk-scope-tag">LUMA</span>
                        </div>
                        <div className="cut-desk-scope-canvas-wrap">
                          <canvas ref={vectorCanvasRef} width={96} height={76} className="cut-desk-scope-canvas" />
                          <span className="cut-desk-scope-tag">VEC</span>
                        </div>
                      </div>
                    ) : (
                      <div className="cut-desk-scopes-grid single">
                        <div className="cut-desk-scope-canvas-wrap">
                          <canvas ref={singleScopeCanvasRef} width={260} height={80} className="cut-desk-scope-canvas" />
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {/* TAB 1: VIDEO (Title Inspector if a Title clip is selected, else Video Transform/Composite/Speed) */}
                {inspectorTab === 'video' && selectedTitleClip && onPatchT1 && (
                  <ResolveTitleInspector
                    clip={selectedTitleClip}
                    onPatchT1={onPatchT1}
                    onRecordHistory={onRecordHistory}
                  />
                )}
                {inspectorTab === 'video' && !selectedTitleClip && (() => {
                const target = gradingTargetV1;
                const tr: ClipTransform = target?.transform ?? DEFAULT_TRANSFORM;
                const activeCurve: SpeedRampPresetId = target?.speedRampPreset ?? 'constant';
                const applyTransform = (patch: Partial<ClipTransform>) => {
                  const clip = ensureColorTarget();
                  if (!clip) return;
                  if (onPatchV1Transform) {
                    onPatchV1Transform(clip.id, patch);
                  } else {
                    onPatchV1(clip.id, { transform: { ...clip.transform, ...patch } }, false);
                  }
                };

                return (
                  <>
                    <div className="cut-desk-video-target-bar">
                      <span className="cut-desk-video-target-name">
                        {target ? target.name : 'No video clip selected'}
                      </span>
                      {target && (
                        <span className="cut-desk-preset-tag">
                          {target.lane ?? target.track}
                        </span>
                      )}
                    </div>

                    {/* Transform: Scale, Position, Rotation, Crop, Flip */}
                    <div className="cut-desk-card" data-testid="inspector-card-transform">
                      <div className="cut-desk-card-head">
                        <span className="cut-desk-card-title">
                          <SlidersHorizontal size={12} /> Transform
                        </span>
                        <button
                          id="cut-desk-reset-transform-btn"
                          data-testid="reset-transform-btn"
                          type="button"
                          className="cut-desk-mini-btn"
                          disabled={!target}
                          onClick={() => {
                            const clip = ensureColorTarget();
                            if (!clip) return;
                            onPatchV1(
                              clip.id,
                              {
                                transform: { ...DEFAULT_TRANSFORM },
                                flipH: false,
                                flipV: false,
                              },
                              true,
                            );
                          }}
                        >
                          <RotateCcw size={10} /> Reset
                        </button>
                      </div>

                      <div className="cut-desk-slider-row">
                        <div className="cut-desk-slider-top">
                          <span>Scale</span>
                          <span className="cut-desk-mono">{Math.round(tr.scale * 100)}%</span>
                        </div>
                        <input
                          id="cut-desk-transform-scale"
                          type="range"
                          min={25}
                          max={300}
                          step={1}
                          disabled={!target}
                          value={Math.round(tr.scale * 100)}
                          className="cut-desk-range"
                          onPointerDown={() => onRecordHistory?.()}
                          onChange={(e) => applyTransform({ scale: Number(e.target.value) / 100 })}
                        />
                      </div>

                      <div className="cut-desk-grid-2">
                        <div className="cut-desk-slider-row">
                          <div className="cut-desk-slider-top">
                            <span>Pos X</span>
                            <span className="cut-desk-mono">{Math.round(tr.posX)}%</span>
                          </div>
                          <input
                            id="cut-desk-transform-posx"
                            type="range"
                            min={-50}
                            max={50}
                            step={1}
                            disabled={!target}
                            value={Math.round(tr.posX)}
                            className="cut-desk-range"
                            onPointerDown={() => onRecordHistory?.()}
                            onChange={(e) => applyTransform({ posX: Number(e.target.value) })}
                          />
                        </div>

                        <div className="cut-desk-slider-row">
                          <div className="cut-desk-slider-top">
                            <span>Pos Y</span>
                            <span className="cut-desk-mono">{Math.round(tr.posY)}%</span>
                          </div>
                          <input
                            id="cut-desk-transform-posy"
                            type="range"
                            min={-50}
                            max={50}
                            step={1}
                            disabled={!target}
                            value={Math.round(tr.posY)}
                            className="cut-desk-range"
                            onPointerDown={() => onRecordHistory?.()}
                            onChange={(e) => applyTransform({ posY: Number(e.target.value) })}
                          />
                        </div>
                      </div>

                      <div className="cut-desk-slider-row">
                        <div className="cut-desk-slider-top">
                          <span>Rotation</span>
                          <span className="cut-desk-mono">{Math.round(tr.rotation)}°</span>
                        </div>
                        <input
                          id="cut-desk-transform-rotation"
                          type="range"
                          min={-180}
                          max={180}
                          step={1}
                          disabled={!target}
                          value={Math.round(tr.rotation)}
                          className="cut-desk-range"
                          onPointerDown={() => onRecordHistory?.()}
                          onChange={(e) => applyTransform({ rotation: Number(e.target.value) })}
                        />
                      </div>

                      <div className="cut-desk-sub-label">Crop</div>
                      <div className="cut-desk-grid-2">
                        <div className="cut-desk-slider-row">
                          <div className="cut-desk-slider-top">
                            <span>Top</span>
                            <span className="cut-desk-mono">{Math.round(tr.cropTop)}%</span>
                          </div>
                          <input
                            id="cut-desk-crop-top"
                            type="range"
                            min={0}
                            max={45}
                            step={1}
                            disabled={!target}
                            value={Math.round(tr.cropTop)}
                            className="cut-desk-range"
                            onPointerDown={() => onRecordHistory?.()}
                            onChange={(e) => applyTransform({ cropTop: Number(e.target.value) })}
                          />
                        </div>

                        <div className="cut-desk-slider-row">
                          <div className="cut-desk-slider-top">
                            <span>Bottom</span>
                            <span className="cut-desk-mono">{Math.round(tr.cropBottom)}%</span>
                          </div>
                          <input
                            id="cut-desk-crop-bottom"
                            type="range"
                            min={0}
                            max={45}
                            step={1}
                            disabled={!target}
                            value={Math.round(tr.cropBottom)}
                            className="cut-desk-range"
                            onPointerDown={() => onRecordHistory?.()}
                            onChange={(e) => applyTransform({ cropBottom: Number(e.target.value) })}
                          />
                        </div>

                        <div className="cut-desk-slider-row">
                          <div className="cut-desk-slider-top">
                            <span>Left</span>
                            <span className="cut-desk-mono">{Math.round(tr.cropLeft)}%</span>
                          </div>
                          <input
                            id="cut-desk-crop-left"
                            type="range"
                            min={0}
                            max={45}
                            step={1}
                            disabled={!target}
                            value={Math.round(tr.cropLeft)}
                            className="cut-desk-range"
                            onPointerDown={() => onRecordHistory?.()}
                            onChange={(e) => applyTransform({ cropLeft: Number(e.target.value) })}
                          />
                        </div>

                        <div className="cut-desk-slider-row">
                          <div className="cut-desk-slider-top">
                            <span>Right</span>
                            <span className="cut-desk-mono">{Math.round(tr.cropRight)}%</span>
                          </div>
                          <input
                            id="cut-desk-crop-right"
                            type="range"
                            min={0}
                            max={45}
                            step={1}
                            disabled={!target}
                            value={Math.round(tr.cropRight)}
                            className="cut-desk-range"
                            onPointerDown={() => onRecordHistory?.()}
                            onChange={(e) => applyTransform({ cropRight: Number(e.target.value) })}
                          />
                        </div>
                      </div>

                      <div className="cut-desk-flip-row">
                        <button
                          id="cut-desk-flip-h"
                          type="button"
                          disabled={!target}
                          className={`cut-desk-toggle-btn ${target?.flipH ? 'active' : ''}`}
                          onClick={() => {
                            const clip = ensureColorTarget();
                            if (clip) onPatchV1(clip.id, { flipH: !clip.flipH }, true);
                          }}
                        >
                          <FlipHorizontal size={12} /> Flip H
                        </button>
                        <button
                          id="cut-desk-flip-v"
                          type="button"
                          disabled={!target}
                          className={`cut-desk-toggle-btn ${target?.flipV ? 'active' : ''}`}
                          onClick={() => {
                            const clip = ensureColorTarget();
                            if (clip) onPatchV1(clip.id, { flipV: !clip.flipV }, true);
                          }}
                        >
                          <FlipVertical size={12} /> Flip V
                        </button>
                      </div>
                    </div>

                    {/* Composite: Opacity, Blend Mode */}
                    <div className="cut-desk-card" data-testid="inspector-card-composite">
                      <div className="cut-desk-card-head">
                        <span className="cut-desk-card-title">
                          <Layers size={12} /> Composite
                        </span>
                        <button
                          id="cut-desk-reset-composite-btn"
                          data-testid="reset-composite-btn"
                          type="button"
                          className="cut-desk-mini-btn"
                          disabled={!target}
                          onClick={() => {
                            const clip = ensureColorTarget();
                            if (!clip) return;
                            onPatchV1(clip.id, { opacity: 1, blendMode: 'normal' }, true);
                          }}
                        >
                          <RotateCcw size={10} /> Reset
                        </button>
                      </div>

                      <div className="cut-desk-slider-row">
                        <div className="cut-desk-slider-top">
                          <span>Opacity</span>
                          <span className="cut-desk-mono">
                            {Math.round((target?.opacity ?? 1) * 100)}%
                          </span>
                        </div>
                        <input
                          id="cut-desk-composite-opacity"
                          type="range"
                          min={0}
                          max={100}
                          step={1}
                          disabled={!target}
                          value={Math.round((target?.opacity ?? 1) * 100)}
                          className="cut-desk-range"
                          onPointerDown={() => onRecordHistory?.()}
                          onChange={(e) => {
                            const clip = ensureColorTarget();
                            if (clip)
                              onPatchV1(clip.id, { opacity: Number(e.target.value) / 100 }, false);
                          }}
                        />
                      </div>

                      <div className="cut-desk-field-row">
                        <label htmlFor="cut-desk-blend-mode" className="cut-desk-field-label">
                          Blend Mode
                        </label>
                        <select
                          id="cut-desk-blend-mode"
                          className="cut-desk-field-select"
                          disabled={!target}
                          value={target?.blendMode ?? 'normal'}
                          onChange={(e) => {
                            const clip = ensureColorTarget();
                            if (clip)
                              onPatchV1(
                                clip.id,
                                { blendMode: e.target.value as VideoBlendMode },
                                true,
                              );
                          }}
                        >
                          {(
                            ['Normal', 'Darken', 'Lighten', 'Contrast', 'Inversion', 'Component'] as const
                          ).map((group) => (
                            <optgroup key={group} label={group}>
                              {VIDEO_BLEND_MODES.filter((bm) => bm.group === group).map((bm) => (
                                <option key={bm.id} value={bm.id}>
                                  {bm.label}
                                </option>
                              ))}
                            </optgroup>
                          ))}
                        </select>
                      </div>
                    </div>

                    {/* Speed / Retime: Speed Slider, Curve Presets, Reverse, Freeze Frame */}
                    <div className="cut-desk-card" data-testid="inspector-card-speed">
                      <div className="cut-desk-card-head">
                        <span className="cut-desk-card-title">
                          <Gauge size={12} /> Speed / Retime
                        </span>
                        <button
                          id="cut-desk-reset-speed-btn"
                          data-testid="reset-speed-btn"
                          type="button"
                          className="cut-desk-mini-btn"
                          disabled={!target}
                          onClick={() => {
                            const clip = ensureColorTarget();
                            if (!clip) return;
                            onPatchV1(
                              clip.id,
                              {
                                speed: 1,
                                speedRampPreset: 'constant',
                                speedRampPoints: undefined,
                                reverse: false,
                              },
                              true,
                            );
                          }}
                        >
                          <RotateCcw size={10} /> Reset
                        </button>
                      </div>

                      <div className="cut-desk-slider-row">
                        <div className="cut-desk-slider-top">
                          <span>Speed</span>
                          <span className="cut-desk-mono">
                            {(target?.speed ?? 1).toFixed(2)}×
                          </span>
                        </div>
                        <input
                          id="cut-desk-speed-slider"
                          type="range"
                          min={0.25}
                          max={4}
                          step={0.05}
                          disabled={!target || target.kind !== 'video'}
                          value={target?.speed ?? 1}
                          className="cut-desk-range"
                          onPointerDown={() => onRecordHistory?.()}
                          onChange={(e) => {
                            const clip = ensureColorTarget();
                            if (clip) {
                              onPatchV1(
                                clip.id,
                                {
                                  speed: Number(e.target.value),
                                  speedRampPreset: 'constant',
                                  speedRampPoints: undefined,
                                },
                                false,
                              );
                            }
                          }}
                        />
                      </div>

                      <div className="cut-desk-sub-label">Speed Curve Presets</div>
                      <div className="cut-desk-curve-grid">
                        {VIDEO_SPEED_CURVE_IDS.map((curveId) => {
                          const preset = SPEED_RAMP_PRESETS[curveId];
                          const isActive = activeCurve === curveId;
                          return (
                            <button
                              key={curveId}
                              type="button"
                              disabled={!target || target.kind !== 'video'}
                              title={preset.desc}
                              className={`cut-desk-curve-pill ${isActive ? 'active' : ''}`}
                              onClick={() => {
                                const clip = ensureColorTarget();
                                if (!clip) return;
                                onPatchV1(
                                  clip.id,
                                  curveId === 'constant'
                                    ? {
                                        speedRampPreset: 'constant',
                                        speedRampPoints: undefined,
                                      }
                                    : {
                                        speedRampPreset: curveId,
                                        speedRampPoints: preset.points.map((p) => ({ ...p })),
                                      },
                                  true,
                                );
                              }}
                            >
                              {preset.label}
                            </button>
                          );
                        })}
                      </div>

                      <div className="cut-desk-field-row">
                        <span className="cut-desk-field-label">Reverse Clip</span>
                        <button
                          id="cut-desk-reverse-toggle"
                          type="button"
                          disabled={!target || target.kind !== 'video'}
                          className={`cut-desk-switch ${target?.reverse ? 'on' : ''}`}
                          aria-label="Toggle Reverse Clip"
                          onClick={() => {
                            const clip = ensureColorTarget();
                            if (clip) onPatchV1(clip.id, { reverse: !clip.reverse }, true);
                          }}
                        />
                      </div>

                      <button
                        id="cut-desk-freeze-frame-btn"
                        type="button"
                        className="cut-desk-secondary-btn"
                        disabled={!target || !onFreezeFrame}
                        onClick={() => onFreezeFrame?.()}
                      >
                        <Camera size={12} /> Insert Freeze Frame (2.0s)
                      </button>
                    </div>
                  </>
                );
              })()}

              {/* TAB: EFFECTS (Applied Video & Audio FX Stack + Quick Creative FX) */}
              {inspectorTab === 'effects' && (
                <div className="cut-desk-card" data-testid="inspector-tab-body-effects">
                  <div className="cut-desk-card-head">
                    <span className="cut-desk-card-title">
                      <Sparkles size={12} /> Clip Effects
                    </span>
                    <button
                      type="button"
                      className="cut-desk-mini-btn"
                      onClick={() => {
                        setLeftCollapsed(false);
                        setLeftTab('effect');
                      }}
                    >
                      Open Library
                    </button>
                  </div>
                  {(gradingTargetV1?.effects?.length ?? 0) > 0 ? (
                    <div className="cut-desk-applied-fx-stack" data-testid="inspector-applied-video-fx">
                      <div className="cut-desk-sub-label">
                        Applied Clip FX ({gradingTargetV1!.effects!.length})
                      </div>
                      {gradingTargetV1!.effects!.map((fx) => {
                        const meta = RESOLVE_EFFECT_CATALOG.find((m) => m.id === fx.id);
                        return (
                          <div key={fx.id} className="cut-desk-applied-fx-row">
                            <div className="cut-desk-applied-fx-top">
                              <button
                                type="button"
                                className={`cut-desk-switch ${fx.enabled ? 'on' : ''}`}
                                aria-label={`Toggle ${meta?.label ?? fx.id}`}
                                onClick={() => {
                                  const nextFx = (gradingTargetV1!.effects ?? []).map((item) =>
                                    item.id === fx.id ? { ...item, enabled: !item.enabled } : item,
                                  );
                                  onPatchV1(gradingTargetV1!.id, { effects: nextFx }, true);
                                }}
                              />
                              <span className="cut-desk-applied-fx-name">
                                {meta?.label ?? fx.id}
                              </span>
                              <span className="cut-desk-mono cut-desk-applied-fx-val">
                                {fx.intensity}%
                              </span>
                              <button
                                type="button"
                                className="cut-desk-tl-mini-icon-btn"
                                title={`Remove ${meta?.label ?? fx.id}`}
                                onClick={() => {
                                  const nextFx = (gradingTargetV1!.effects ?? []).filter(
                                    (item) => item.id !== fx.id,
                                  );
                                  onPatchV1(gradingTargetV1!.id, { effects: nextFx }, true);
                                }}
                              >
                                <X size={10} />
                              </button>
                            </div>
                            <input
                              type="range"
                              min={0}
                              max={100}
                              step={1}
                              value={fx.intensity}
                              className="cut-desk-range"
                              onPointerDown={() => onRecordHistory?.()}
                              onChange={(e) => {
                                const intensity = Number(e.target.value);
                                const nextFx = (gradingTargetV1!.effects ?? []).map((item) =>
                                  item.id === fx.id ? { ...item, intensity } : item,
                                );
                                onPatchV1(gradingTargetV1!.id, { effects: nextFx }, false);
                              }}
                            />
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    <div style={{ fontSize: 11, color: 'var(--desk-text-3)', padding: '6px 0' }}>
                      Drag any Video FX or Audio FX from the Effects panel onto a timeline clip.
                    </div>
                  )}
                </div>
              )}

              {/* TAB: TRANSITION */}
              {inspectorTab === 'transition' && (
                <div className="cut-desk-card" data-testid="inspector-tab-body-transition">
                  <div className="cut-desk-card-head">
                    <span className="cut-desk-card-title">
                      <Wand2 size={12} /> Clip Transition
                    </span>
                  </div>
                  <div className="cut-desk-field-row">
                    <span className="cut-desk-field-label">Transition In</span>
                    <select
                      className="cut-desk-field-select"
                      disabled={!gradingTargetV1}
                      value={gradingTargetV1?.transitionIn ?? 'none'}
                      onChange={(e) => {
                        if (!gradingTargetV1) return;
                        const kind = e.target.value as TransitionKind;
                        onPatchV1(
                          gradingTargetV1.id,
                          { transitionIn: kind, transitionDuration: kind === 'none' ? 0 : 0.6 },
                          true,
                        );
                      }}
                    >
                      <option value="none">None</option>
                      {RESOLVE_TRANSITION_CATALOG.map((tr) => (
                        <option key={tr.kind} value={tr.kind}>
                          {tr.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="cut-desk-slider-row">
                    <div className="cut-desk-slider-top">
                      <span>Duration</span>
                      <span className="cut-desk-mono">
                        {(gradingTargetV1?.transitionDuration ?? 0).toFixed(2)}s
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0.1}
                      max={3}
                      step={0.1}
                      disabled={!gradingTargetV1 || gradingTargetV1.transitionIn === 'none'}
                      value={gradingTargetV1?.transitionDuration ?? 0.5}
                      className="cut-desk-range"
                      onPointerDown={() => onRecordHistory?.()}
                      onChange={(e) => {
                        if (!gradingTargetV1) return;
                        onPatchV1(
                          gradingTargetV1.id,
                          { transitionDuration: Number(e.target.value) },
                          false,
                        );
                      }}
                    />
                  </div>
                </div>
              )}

              {/* TAB: FILE / METADATA */}
              {inspectorTab === 'file' && (() => {
                const clip = selectedAudio?.clip ?? gradingTargetV1;
                const asset = clip ? mediaBinById.get(clip.mediaId) : null;
                return (
                  <div className="cut-desk-card" data-testid="inspector-tab-body-file">
                    <div className="cut-desk-card-head">
                      <span className="cut-desk-card-title">
                        <FileText size={12} /> File &amp; Metadata
                      </span>
                    </div>
                    <div className="cut-desk-attr-table">
                      <div><span>Clip Name</span><span className="cut-desk-mono">{clip?.name ?? '—'}</span></div>
                      <div><span>Start TC</span><span className="cut-desk-mono">{clip ? fmtResolveTimecode(clip.start) : '—'}</span></div>
                      <div><span>Duration</span><span className="cut-desk-mono">{clip ? fmtClipDurationTc(clip.duration) : '—'}</span></div>
                      <div><span>Resolution</span><span className="cut-desk-mono">{asset ? `${asset.width}×${asset.height}` : '1920×1080'}</span></div>
                      <div><span>Frame Rate</span><span className="cut-desk-mono">{asset?.fps ?? 30} fps</span></div>
                      <div><span>Codec</span><span className="cut-desk-mono">{asset?.codec ?? 'H.264 / PCM'}</span></div>
                    </div>
                  </div>
                );
              })()}

              {/* TAB 2: COLOR / IMAGE (Primary Wheels, Balance, Tonal Range & FX) */}
              {(inspectorTab === 'color' || inspectorTab === 'image') && (
                <>
                  {/* 3-Way Color Wheels (Lift / Gamma / Gain) */}
                  <div className="cut-desk-card" data-testid="inspector-card-color-wheels">
                    <div className="cut-desk-card-head">
                      <span className="cut-desk-card-title">3-Way Color Wheels</span>
                      <button
                        id="cut-desk-reset-wheels-btn"
                        type="button"
                        className="cut-desk-mini-btn"
                        disabled={!gradingTargetV1}
                        onClick={() => {
                          const target = ensureColorTarget();
                          if (target) onResetGrade(target.id);
                          setInputLutId('none');
                        }}
                      >
                        <RotateCcw size={10} /> Reset All
                      </button>
                    </div>

                    <div className="cut-desk-wheels-grid">
                      <DesktopColorWheel
                        id="cut-desk-wheel-lift"
                        label="Lift"
                        value={activeGrade.lift}
                        onStartEdit={() => onRecordHistory?.()}
                        onChange={(next) => {
                          const target = ensureColorTarget();
                          if (target) onPatchV1Color(target.id, { lift: next }, false);
                        }}
                      />
                      <DesktopColorWheel
                        id="cut-desk-wheel-gamma"
                        label="Gamma"
                        value={activeGrade.gamma}
                        onStartEdit={() => onRecordHistory?.()}
                        onChange={(next) => {
                          const target = ensureColorTarget();
                          if (target) onPatchV1Color(target.id, { gamma: next }, false);
                        }}
                      />
                      <DesktopColorWheel
                        id="cut-desk-wheel-gain"
                        label="Gain"
                        value={activeGrade.gain}
                        onStartEdit={() => onRecordHistory?.()}
                        onChange={(next) => {
                          const target = ensureColorTarget();
                          if (target) onPatchV1Color(target.id, { gain: next }, false);
                        }}
                      />
                    </div>
                  </div>

                  {/* Primary Balance: Exposure, Contrast, Saturation, Temperature, Tint */}
                  <div className="cut-desk-card" data-testid="inspector-card-primary-balance">
                    <div className="cut-desk-card-head">
                      <span className="cut-desk-card-title">
                        <Sliders size={12} /> Primary Balance
                      </span>
                      <button
                        type="button"
                        className="cut-desk-mini-btn"
                        disabled={!gradingTargetV1}
                        onClick={() => {
                          const target = ensureColorTarget();
                          if (!target) return;
                          onRecordHistory?.();
                          onPatchV1Color(
                            target.id,
                            {
                              exposure: 0,
                              contrast: 100,
                              saturation: 100,
                              temperature: 0,
                              tint: 0,
                            },
                            false,
                          );
                        }}
                      >
                        <RotateCcw size={10} /> Reset
                      </button>
                    </div>

                    <div className="cut-desk-slider-row">
                      <div className="cut-desk-slider-top">
                        <span>Exposure</span>
                        <span className="cut-desk-mono">{activeGrade.exposure.toFixed(2)} EV</span>
                      </div>
                      <input
                        id="cut-desk-color-exposure"
                        type="range"
                        min={-2}
                        max={2}
                        step={0.05}
                        disabled={!gradingTargetV1}
                        value={activeGrade.exposure}
                        className="cut-desk-range"
                        onPointerDown={() => onRecordHistory?.()}
                        onChange={(e) => {
                          const target = ensureColorTarget();
                          if (target)
                            onPatchV1Color(target.id, { exposure: Number(e.target.value) }, false);
                        }}
                      />
                    </div>

                    <div className="cut-desk-grid-2">
                      <div className="cut-desk-slider-row">
                        <div className="cut-desk-slider-top">
                          <span>Contrast</span>
                          <span className="cut-desk-mono">{activeGrade.contrast}%</span>
                        </div>
                        <input
                          id="cut-desk-color-contrast"
                          type="range"
                          min={50}
                          max={160}
                          step={1}
                          disabled={!gradingTargetV1}
                          value={activeGrade.contrast}
                          className="cut-desk-range"
                          onPointerDown={() => onRecordHistory?.()}
                          onChange={(e) => {
                            const target = ensureColorTarget();
                            if (target)
                              onPatchV1Color(target.id, { contrast: Number(e.target.value) }, false);
                          }}
                        />
                      </div>

                      <div className="cut-desk-slider-row">
                        <div className="cut-desk-slider-top">
                          <span>Saturation</span>
                          <span className="cut-desk-mono">{activeGrade.saturation}%</span>
                        </div>
                        <input
                          id="cut-desk-color-saturation"
                          type="range"
                          min={0}
                          max={200}
                          step={1}
                          disabled={!gradingTargetV1}
                          value={activeGrade.saturation}
                          className="cut-desk-range"
                          onPointerDown={() => onRecordHistory?.()}
                          onChange={(e) => {
                            const target = ensureColorTarget();
                            if (target)
                              onPatchV1Color(
                                target.id,
                                { saturation: Number(e.target.value) },
                                false,
                              );
                          }}
                        />
                      </div>

                      <div className="cut-desk-slider-row">
                        <div className="cut-desk-slider-top">
                          <span>Temperature</span>
                          <span className="cut-desk-mono">
                            {activeGrade.temperature > 0
                              ? `+${activeGrade.temperature}`
                              : activeGrade.temperature}
                          </span>
                        </div>
                        <input
                          id="cut-desk-color-temperature"
                          type="range"
                          min={-100}
                          max={100}
                          step={1}
                          disabled={!gradingTargetV1}
                          value={activeGrade.temperature}
                          className="cut-desk-range"
                          onPointerDown={() => onRecordHistory?.()}
                          onChange={(e) => {
                            const target = ensureColorTarget();
                            if (target)
                              onPatchV1Color(
                                target.id,
                                { temperature: Number(e.target.value) },
                                false,
                              );
                          }}
                        />
                      </div>

                      <div className="cut-desk-slider-row">
                        <div className="cut-desk-slider-top">
                          <span>Tint</span>
                          <span className="cut-desk-mono">
                            {activeGrade.tint > 0 ? `+${activeGrade.tint}` : activeGrade.tint}
                          </span>
                        </div>
                        <input
                          id="cut-desk-color-tint"
                          type="range"
                          min={-100}
                          max={100}
                          step={1}
                          disabled={!gradingTargetV1}
                          value={activeGrade.tint}
                          className="cut-desk-range"
                          onPointerDown={() => onRecordHistory?.()}
                          onChange={(e) => {
                            const target = ensureColorTarget();
                            if (target)
                              onPatchV1Color(target.id, { tint: Number(e.target.value) }, false);
                          }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* Tonal Range: Highlights, Shadows, Whites, Blacks */}
                  <div className="cut-desk-card" data-testid="inspector-card-tonal-range">
                    <div className="cut-desk-card-head">
                      <span className="cut-desk-card-title">Tonal Range</span>
                      <button
                        type="button"
                        className="cut-desk-mini-btn"
                        disabled={!gradingTargetV1}
                        onClick={() => {
                          const target = ensureColorTarget();
                          if (!target) return;
                          onRecordHistory?.();
                          onPatchV1Color(
                            target.id,
                            { highlights: 0, shadows: 0, whites: 0, blacks: 0 },
                            false,
                          );
                        }}
                      >
                        <RotateCcw size={10} /> Reset
                      </button>
                    </div>

                    <div className="cut-desk-grid-2">
                      <div className="cut-desk-slider-row">
                        <div className="cut-desk-slider-top">
                          <span>Highlights</span>
                          <span className="cut-desk-mono">{activeGrade.highlights}</span>
                        </div>
                        <input
                          id="cut-desk-color-highlights"
                          type="range"
                          min={-100}
                          max={100}
                          step={1}
                          disabled={!gradingTargetV1}
                          value={activeGrade.highlights}
                          className="cut-desk-range"
                          onPointerDown={() => onRecordHistory?.()}
                          onChange={(e) => {
                            const target = ensureColorTarget();
                            if (target)
                              onPatchV1Color(
                                target.id,
                                { highlights: Number(e.target.value) },
                                false,
                              );
                          }}
                        />
                      </div>

                      <div className="cut-desk-slider-row">
                        <div className="cut-desk-slider-top">
                          <span>Shadows</span>
                          <span className="cut-desk-mono">{activeGrade.shadows}</span>
                        </div>
                        <input
                          id="cut-desk-color-shadows"
                          type="range"
                          min={-100}
                          max={100}
                          step={1}
                          disabled={!gradingTargetV1}
                          value={activeGrade.shadows}
                          className="cut-desk-range"
                          onPointerDown={() => onRecordHistory?.()}
                          onChange={(e) => {
                            const target = ensureColorTarget();
                            if (target)
                              onPatchV1Color(target.id, { shadows: Number(e.target.value) }, false);
                          }}
                        />
                      </div>

                      <div className="cut-desk-slider-row">
                        <div className="cut-desk-slider-top">
                          <span>Whites</span>
                          <span className="cut-desk-mono">{activeGrade.whites ?? 0}</span>
                        </div>
                        <input
                          id="cut-desk-color-whites"
                          type="range"
                          min={-100}
                          max={100}
                          step={1}
                          disabled={!gradingTargetV1}
                          value={activeGrade.whites ?? 0}
                          className="cut-desk-range"
                          onPointerDown={() => onRecordHistory?.()}
                          onChange={(e) => {
                            const target = ensureColorTarget();
                            if (target)
                              onPatchV1Color(target.id, { whites: Number(e.target.value) }, false);
                          }}
                        />
                      </div>

                      <div className="cut-desk-slider-row">
                        <div className="cut-desk-slider-top">
                          <span>Blacks</span>
                          <span className="cut-desk-mono">{activeGrade.blacks ?? 0}</span>
                        </div>
                        <input
                          id="cut-desk-color-blacks"
                          type="range"
                          min={-100}
                          max={100}
                          step={1}
                          disabled={!gradingTargetV1}
                          value={activeGrade.blacks ?? 0}
                          className="cut-desk-range"
                          onPointerDown={() => onRecordHistory?.()}
                          onChange={(e) => {
                            const target = ensureColorTarget();
                            if (target)
                              onPatchV1Color(target.id, { blacks: Number(e.target.value) }, false);
                          }}
                        />
                      </div>
                    </div>
                  </div>

                  {/* FX & Look Sliders + Backed Creative FX Stack */}
                  <div className="cut-desk-card" data-testid="inspector-card-color-fx">
                    <div className="cut-desk-card-head">
                      <span className="cut-desk-card-title">
                        <Sparkles size={12} /> FX &amp; Look
                      </span>
                      <button
                        type="button"
                        className="cut-desk-mini-btn"
                        disabled={!gradingTargetV1}
                        onClick={() => {
                          const target = ensureColorTarget();
                          if (!target) return;
                          onRecordHistory?.();
                          onPatchV1Color(
                            target.id,
                            { vignette: 0, sharpen: 0, blur: 0, grain: 0 },
                            false,
                          );
                          onPatchV1(target.id, { effects: [] }, false);
                        }}
                      >
                        <RotateCcw size={10} /> Reset FX
                      </button>
                    </div>

                    <div className="cut-desk-grid-2">
                      <div className="cut-desk-slider-row">
                        <div className="cut-desk-slider-top">
                          <span>Vignette</span>
                          <span className="cut-desk-mono">{activeGrade.vignette}%</span>
                        </div>
                        <input
                          id="cut-desk-fx-vignette"
                          type="range"
                          min={0}
                          max={100}
                          step={1}
                          disabled={!gradingTargetV1}
                          value={activeGrade.vignette}
                          className="cut-desk-range"
                          onPointerDown={() => onRecordHistory?.()}
                          onChange={(e) => {
                            const target = ensureColorTarget();
                            if (target)
                              onPatchV1Color(
                                target.id,
                                { vignette: Number(e.target.value) },
                                false,
                              );
                          }}
                        />
                      </div>

                      <div className="cut-desk-slider-row">
                        <div className="cut-desk-slider-top">
                          <span>Sharpen</span>
                          <span className="cut-desk-mono">{activeGrade.sharpen ?? 0}%</span>
                        </div>
                        <input
                          id="cut-desk-fx-sharpen"
                          type="range"
                          min={0}
                          max={100}
                          step={1}
                          disabled={!gradingTargetV1}
                          value={activeGrade.sharpen ?? 0}
                          className="cut-desk-range"
                          onPointerDown={() => onRecordHistory?.()}
                          onChange={(e) => {
                            const target = ensureColorTarget();
                            if (target)
                              onPatchV1Color(target.id, { sharpen: Number(e.target.value) }, false);
                          }}
                        />
                      </div>

                      <div className="cut-desk-slider-row">
                        <div className="cut-desk-slider-top">
                          <span>Blur</span>
                          <span className="cut-desk-mono">{activeGrade.blur ?? 0}%</span>
                        </div>
                        <input
                          id="cut-desk-fx-blur"
                          type="range"
                          min={0}
                          max={100}
                          step={1}
                          disabled={!gradingTargetV1}
                          value={activeGrade.blur ?? 0}
                          className="cut-desk-range"
                          onPointerDown={() => onRecordHistory?.()}
                          onChange={(e) => {
                            const target = ensureColorTarget();
                            if (target)
                              onPatchV1Color(target.id, { blur: Number(e.target.value) }, false);
                          }}
                        />
                      </div>

                      <div className="cut-desk-slider-row">
                        <div className="cut-desk-slider-top">
                          <span>Film Grain</span>
                          <span className="cut-desk-mono">{activeGrade.grain ?? 0}%</span>
                        </div>
                        <input
                          id="cut-desk-fx-grain"
                          type="range"
                          min={0}
                          max={100}
                          step={1}
                          disabled={!gradingTargetV1}
                          value={activeGrade.grain ?? 0}
                          className="cut-desk-range"
                          onPointerDown={() => onRecordHistory?.()}
                          onChange={(e) => {
                            const target = ensureColorTarget();
                            if (target)
                              onPatchV1Color(target.id, { grain: Number(e.target.value) }, false);
                          }}
                        />
                      </div>
                    </div>

                    {(gradingTargetV1?.effects?.length ?? 0) > 0 && (
                      <div className="cut-desk-applied-fx-stack" data-testid="inspector-applied-video-fx">
                        <div className="cut-desk-sub-label">
                          Applied Clip FX ({gradingTargetV1!.effects!.length})
                        </div>
                        {gradingTargetV1!.effects!.map((fx) => {
                          const meta = RESOLVE_EFFECT_CATALOG.find((m) => m.id === fx.id);
                          return (
                            <div key={fx.id} className="cut-desk-applied-fx-row">
                              <div className="cut-desk-applied-fx-top">
                                <button
                                  type="button"
                                  className={`cut-desk-switch ${fx.enabled ? 'on' : ''}`}
                                  aria-label={`Toggle ${meta?.label ?? fx.id}`}
                                  onClick={() => {
                                    const nextFx = (gradingTargetV1!.effects ?? []).map((item) =>
                                      item.id === fx.id ? { ...item, enabled: !item.enabled } : item,
                                    );
                                    onPatchV1(gradingTargetV1!.id, { effects: nextFx }, true);
                                  }}
                                />
                                <span className="cut-desk-applied-fx-name">
                                  {meta?.label ?? fx.id}
                                </span>
                                <span className="cut-desk-mono cut-desk-applied-fx-val">
                                  {fx.intensity}%
                                </span>
                                <button
                                  type="button"
                                  className="cut-desk-tl-mini-icon-btn"
                                  title={`Remove ${meta?.label ?? fx.id}`}
                                  aria-label={`Remove ${meta?.label ?? fx.id}`}
                                  onClick={() => {
                                    const nextFx = (gradingTargetV1!.effects ?? []).filter(
                                      (item) => item.id !== fx.id,
                                    );
                                    onPatchV1(gradingTargetV1!.id, { effects: nextFx }, true);
                                  }}
                                >
                                  <X size={10} />
                                </button>
                              </div>
                              <input
                                type="range"
                                min={0}
                                max={100}
                                step={1}
                                value={fx.intensity}
                                className="cut-desk-range"
                                aria-label={`${meta?.label ?? fx.id} Intensity`}
                                onPointerDown={() => onRecordHistory?.()}
                                onChange={(e) => {
                                  const intensity = Number(e.target.value);
                                  const nextFx = (gradingTargetV1!.effects ?? []).map((item) =>
                                    item.id === fx.id ? { ...item, intensity } : item,
                                  );
                                  onPatchV1(gradingTargetV1!.id, { effects: nextFx }, false);
                                }}
                              />
                            </div>
                          );
                        })}
                      </div>
                    )}

                    <div className="cut-desk-sub-label">Creative FX Filters</div>
                    <div className="cut-desk-curve-grid">
                      {COLOR_CREATIVE_FX.map((fx) => {
                        const isActive = Boolean(
                          gradingTargetV1?.effects?.some((e) => e.id === fx.id && e.enabled),
                        );
                        return (
                          <button
                            key={fx.id}
                            type="button"
                            disabled={!gradingTargetV1 || !onToggleEffect}
                            title={fx.desc}
                            className={`cut-desk-curve-pill ${isActive ? 'active' : ''}`}
                            onClick={() => onToggleEffect?.(fx.id)}
                          >
                            {fx.label}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                </>
              )}

              {/* TAB 3: AUDIO (DaVinci Resolve Studio 21 Audio Inspector) */}
              {inspectorTab === 'audio' && (() => {
                const resolvedAudio =
                  selectedAudio ??
                  (a1Clips[0] ? { track: 'A1' as const, clip: a1Clips[0] } : null) ??
                  (a2Clips[0] ? { track: 'A2' as const, clip: a2Clips[0] } : null);
                const videoAudioFallback =
                  !resolvedAudio && gradingTargetV1 && gradingTargetV1.kind === 'video'
                    ? gradingTargetV1
                    : null;
                return (
                  <ResolveAudioInspector
                    resolvedAudio={resolvedAudio}
                    videoAudioFallback={videoAudioFallback}
                    channels={channels}
                    onUpdateChannel={onUpdateChannel}
                    onPatchAudio={onPatchAudio}
                    onPatchV1={onPatchV1}
                    onRecordHistory={onRecordHistory}
                    fmtTimecode={fmtResolveTimecode}
                  />
                );
              })()}

              {/* TAB 3: MASKS (Clip Mask & Quick Graphic Overlays — Composite lives exclusively in VIDEO tab) */}
              {inspectorTab === 'masks' && (
                <>
                  <div className="cut-desk-card">
                    <div className="cut-desk-card-head">
                      <span className="cut-desk-card-title">
                        <Layers size={12} /> Clip Mask
                      </span>
                      <button
                        type="button"
                        className="cut-desk-mini-btn"
                        disabled={!gradingTargetV1}
                        onClick={() => {
                          const target = ensureColorTarget();
                          if (target) {
                            onPatchV1(
                              target.id,
                              { maskShape: 'none', maskFeather: 0, maskInvert: false },
                              true,
                            );
                          }
                        }}
                      >
                        <RotateCcw size={10} /> Reset
                      </button>
                    </div>

                    <div className="cut-desk-field-row">
                      <label htmlFor="cut-desk-mask-shape" className="cut-desk-field-label">
                        Mask Shape
                      </label>
                      <select
                        id="cut-desk-mask-shape"
                        className="cut-desk-field-select"
                        value={gradingTargetV1?.maskShape ?? 'none'}
                        onChange={(e) => {
                          const target = ensureColorTarget();
                          if (target)
                            onPatchV1(
                              target.id,
                              { maskShape: e.target.value as VideoMaskShape },
                              true,
                            );
                        }}
                      >
                        {MASK_SHAPES.map((m) => (
                          <option key={m.id} value={m.id}>
                            {m.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="cut-desk-slider-row">
                      <div className="cut-desk-slider-top">
                        <span>Mask Feather</span>
                        <span className="cut-desk-mono">{gradingTargetV1?.maskFeather ?? 0}%</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={gradingTargetV1?.maskFeather ?? 0}
                        className="cut-desk-range"
                        onPointerDown={() => onRecordHistory?.()}
                        onChange={(e) => {
                          const target = ensureColorTarget();
                          if (target)
                            onPatchV1(target.id, { maskFeather: Number(e.target.value) }, false);
                        }}
                      />
                    </div>

                    <div className="cut-desk-field-row">
                      <span className="cut-desk-field-label">Invert Mask</span>
                      <button
                        type="button"
                        className={`cut-desk-switch ${gradingTargetV1?.maskInvert ? 'on' : ''}`}
                        aria-label="Invert Mask"
                        onClick={() => {
                          const target = ensureColorTarget();
                          if (target)
                            onPatchV1(target.id, { maskInvert: !target.maskInvert }, true);
                        }}
                      />
                    </div>
                  </div>

                  <div className="cut-desk-card">
                    <div className="cut-desk-card-head">
                      <span className="cut-desk-card-title">Quick Graphic Overlays</span>
                    </div>
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                      {OVERLAY_ELEMENT_PRESETS.slice(0, 5).map((preset) => (
                        <button
                          key={`${preset.kind}-${preset.label}`}
                          type="button"
                          className="cut-desk-preset-row"
                          onClick={() => onAddOverlayPreset(preset)}
                        >
                          <span>{preset.label}</span>
                          <span className="cut-desk-preset-tag">+ V2</span>
                        </button>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {/* TAB 4: EXPORT (WebCodecs MP4 / WebM + FFmpeg WASM) */}
              {inspectorTab === 'export' && (
                <>
                  <div className="cut-desk-card">
                    <div className="cut-desk-card-head">
                      <span className="cut-desk-card-title">
                        <Gauge size={12} /> Web Export Settings
                      </span>
                    </div>

                    <div className="cut-desk-field-row">
                      <label htmlFor="cut-desk-export-codec" className="cut-desk-field-label">
                        Codec / Container
                      </label>
                      <select
                        id="cut-desk-export-codec"
                        className="cut-desk-field-select"
                        value={exportCodecChoice}
                        onChange={(e) => {
                          const next = e.target.value as 'h265-10bit' | 'h264-mp4' | 'vp9-webm';
                          setExportCodecChoice(next);
                          onChangeDeliver({
                            ...deliver,
                            format: next === 'vp9-webm' ? 'webm' : 'mp4',
                          });
                        }}
                      >
                        <option value="h265-10bit">
                          {hevcSupported
                            ? '10-bit H.265 / MP4 (WebCodecs Ready)'
                            : '10-bit H.265 / MP4 (Auto-fallback H.264)'}
                        </option>
                        <option value="h264-mp4">H.264 / MP4 (WebCodecs + WASM)</option>
                        <option value="vp9-webm">VP9 / WebM (Client-Side)</option>
                      </select>
                    </div>

                    <div className="cut-desk-field-row">
                      <label htmlFor="cut-desk-export-res" className="cut-desk-field-label">
                        Resolution
                      </label>
                      <select
                        id="cut-desk-export-res"
                        className="cut-desk-field-select"
                        value={`${deliver.width}x${deliver.height}`}
                        onChange={(e) => {
                          const [w, h] = e.target.value.split('x').map(Number);
                          onChangeDeliver({ ...deliver, width: w, height: h });
                        }}
                      >
                        <option value="1280x720">1280×720 (720p HD)</option>
                        <option value="1920x1080">1920×1080 (1080p Full HD)</option>
                        <option value="3840x2160">3840×2160 (4K UHD)</option>
                      </select>
                    </div>

                    <div className="cut-desk-field-row">
                      <label htmlFor="cut-desk-export-fps" className="cut-desk-field-label">
                        Frame Rate
                      </label>
                      <select
                        id="cut-desk-export-fps"
                        className="cut-desk-field-select"
                        value={deliver.fps}
                        onChange={(e) =>
                          onChangeDeliver({ ...deliver, fps: Number(e.target.value) })
                        }
                      >
                        <option value={24}>24 fps (Cinema)</option>
                        <option value={30}>30 fps (Standard)</option>
                        <option value={60}>60 fps (Smooth)</option>
                      </select>
                    </div>

                    <button
                      id="cut-desk-render-now-btn"
                      type="button"
                      className="cut-desk-primary-btn"
                      onClick={onRenderImmediate}
                    >
                      <Download size={14} /> Render &amp; Export Video
                    </button>

                    <button
                      type="button"
                      className="cut-desk-secondary-btn"
                      onClick={onOpenExportModal}
                    >
                      Advanced Export Settings…
                    </button>
                  </div>
                </>
              )}
            </div>
          </aside>
          </>
        )}
        </div>

        {/* CRISP HORIZONTAL DRAG-RESIZE SPLITTER BAR ALONG TOP EDGE OF TIMELINE DOCK */}
        {!isFullScreen && (
          <div
            className="cut-desk-tl-splitter"
            data-testid="timeline-resize-splitter"
            role="separator"
            aria-orientation="horizontal"
            aria-label="Drag to resize timeline height"
            title="Drag up or down to resize Timeline"
            onPointerDown={startTimelineResize}
          >
            <div className="cut-desk-tl-splitter-grip" />
          </div>
        )}

        {/* ZONE 5: Full-Width Contractable & Expandable Bottom Timeline + Mixer Dock */}
        <section
          className={`cut-desk-timeline ${timelineCollapsed ? 'collapsed' : ''}`}
          data-testid="bottom-timeline-dock"
          style={
            timelineCollapsed
              ? { height: 36, minHeight: 36, maxHeight: 36 }
              : { height: timelineHeight, minHeight: 240 }
          }
          aria-label="Multi-Track Timeline"
        >
          {/* DaVinci Resolve–Style Multi-Zone Timeline Toolbar */}
          <div style={{ position: 'relative', flexShrink: 0, zIndex: 25 }}>
            <div className="cut-desk-tl-toolbar" data-testid="timeline-toolbar">
              {/* LEFT ZONE: Add Track, Track Settings */}
              <div className="cut-desk-tl-toolbar-group">
                <button
                  type="button"
                  className={`cut-desk-tl-icon-btn ${addTrackMenuOpen ? 'active' : ''}`}
                  data-testid="toolbar-add-track-menu"
                  aria-expanded={addTrackMenuOpen}
                  title="Add Track (Video / Audio)"
                  aria-label="Add Track"
                  onClick={() => {
                    setAddTrackMenuOpen((v) => !v);
                    setTrackSettingsId(null);
                  }}
                >
                  <Plus size={14} />
                </button>
                <button
                  type="button"
                  className={`cut-desk-tl-icon-btn ${trackSettingsId !== null ? 'active' : ''}`}
                  data-testid="toolbar-track-settings"
                  aria-expanded={trackSettingsId !== null}
                  title="Track & Timeline Settings"
                  aria-label="Track Settings"
                  onClick={() => {
                    if (trackSettingsId !== null) {
                      setTrackSettingsId(null);
                    } else {
                      setTrackSettingsId(orderedTracks[0] ?? 'V1');
                      setAddTrackMenuOpen(false);
                    }
                  }}
                >
                  <Settings size={13} />
                </button>
              </div>

              {/* CENTER TOOL CLUSTER: Select, Trim, Blade, Ripple/Insert, Snap, Link, Lock, Flags/Markers, Zoom */}
              <div className="cut-desk-tl-center-tools" data-testid="timeline-center-tools">
                <button
                  type="button"
                  className={`cut-desk-tl-icon-btn resolve-select ${timelineTool === 'select' ? 'active' : ''}`}
                  data-tool="select"
                  aria-pressed={timelineTool === 'select'}
                  title="Select / Pointer Tool (A / V)"
                  aria-label="Select Tool"
                  onClick={() => onSelectTool('select')}
                >
                  <MousePointer2 size={13} />
                </button>
                <button
                  type="button"
                  className={`cut-desk-tl-icon-btn ${timelineTool === 'roll' ? 'active' : ''}`}
                  data-tool="trim"
                  aria-pressed={timelineTool === 'roll'}
                  title="Trim Edit Mode (T)"
                  aria-label="Trim Tool"
                  onClick={() => onSelectTool('roll')}
                >
                  <SlidersHorizontal size={13} />
                </button>
                <button
                  type="button"
                  className={`cut-desk-tl-icon-btn ${timelineTool === 'blade' ? 'active' : ''}`}
                  data-tool="blade"
                  aria-pressed={timelineTool === 'blade'}
                  title="Blade Edit Mode (B · Click again to split at playhead)"
                  aria-label="Blade Split Tool"
                  onClick={() => {
                    if (timelineTool === 'blade') {
                      onSplitAtTime(playhead);
                    } else {
                      onSelectTool('blade');
                    }
                  }}
                >
                  <Scissors size={13} />
                </button>
                <button
                  type="button"
                  className={`cut-desk-tl-icon-btn ${timelineTool === 'ripple' || magneticRipple ? 'active' : ''}`}
                  data-tool="ripple"
                  aria-pressed={timelineTool === 'ripple' || magneticRipple}
                  title="Insert / Magnetic Ripple Mode (R)"
                  aria-label="Insert Ripple Mode"
                  onClick={() => {
                    if (timelineTool === 'ripple') {
                      onToggleMagneticRipple?.();
                    } else {
                      onSelectTool('ripple');
                      if (!magneticRipple) onToggleMagneticRipple?.();
                    }
                  }}
                >
                  <MoveHorizontal size={13} />
                </button>

                <span className="cut-desk-tl-sep" />

                <button
                  type="button"
                  className={`cut-desk-tl-icon-btn ${snapEnabled ? 'active' : ''}`}
                  data-testid="toolbar-snap-toggle"
                  aria-pressed={snapEnabled}
                  title={snapEnabled ? 'Snapping ON (N)' : 'Snapping OFF (N)'}
                  aria-label="Toggle Snapping"
                  onClick={onToggleSnap}
                >
                  <Magnet size={13} />
                </button>
                <button
                  type="button"
                  className={`cut-desk-tl-icon-btn ${linkToggleState === 'unlink' ? 'active' : ''}`}
                  data-testid="toolbar-link-toggle"
                  aria-pressed={linkToggleState === 'unlink'}
                  disabled={linkToggleState === 'disabled' || !onToggleLinkSelected}
                  title={
                    linkToggleState === 'unlink'
                      ? 'Linked Selection ON (Ctrl+L)'
                      : 'Link Video & Audio (Ctrl+L)'
                  }
                  aria-label="Link or Unlink Clips"
                  onClick={() => onToggleLinkSelected?.()}
                >
                  {linkToggleState === 'unlink' ? <Link2 size={13} /> : <Unlink2 size={13} />}
                </button>
                <button
                  type="button"
                  className={`cut-desk-tl-icon-btn ${positionLock ? 'active' : ''}`}
                  data-testid="toolbar-position-lock"
                  aria-pressed={positionLock}
                  title={positionLock ? 'Position Lock ON (clips locked in place)' : 'Position Lock OFF'}
                  aria-label="Toggle Position Lock"
                  onClick={() => setPositionLock((v) => !v)}
                >
                  {positionLock ? <Lock size={12} /> : <Unlock size={12} />}
                </button>

                <span className="cut-desk-tl-sep" />

                <button
                  type="button"
                  className="cut-desk-tl-icon-btn"
                  data-testid="toolbar-add-flag"
                  disabled={!onAddMarker}
                  title="Add Flag / Marker at Playhead (M)"
                  aria-label="Add Flag"
                  onClick={() => onAddMarker?.()}
                >
                  <Flag size={12} style={{ color: '#38bdf8' }} />
                </button>
                <button
                  type="button"
                  className="cut-desk-tl-icon-btn"
                  data-testid="toolbar-add-marker"
                  disabled={!onAddMarker}
                  title="Add Marker at Playhead (M)"
                  aria-label="Add Marker"
                  onClick={() => onAddMarker?.()}
                >
                  <Bookmark size={12} style={{ color: '#38bdf8' }} />
                </button>

                <span className="cut-desk-tl-sep" />

                <button
                  type="button"
                  className="cut-desk-tl-icon-btn"
                  data-testid="toolbar-duplicate-btn"
                  disabled={selectedKeys.length === 0 || !onDuplicateSelected}
                  title="Duplicate Selected Clip (Ctrl+D)"
                  aria-label="Duplicate Selected"
                  onClick={() => onDuplicateSelected?.()}
                >
                  <Copy size={12} />
                </button>
                <button
                  type="button"
                  className="cut-desk-tl-icon-btn danger"
                  data-testid="toolbar-delete-btn"
                  disabled={selectedKeys.length === 0}
                  title="Delete Selected Clip (Del)"
                  aria-label="Delete Selected"
                  onClick={onDeleteSelected}
                >
                  <Trash2 size={12} />
                </button>

                <span className="cut-desk-tl-sep" />

                {/* Fit-to-timeline & Zoom slider */}
                <button
                  type="button"
                  className="cut-desk-tl-mini-icon-btn"
                  data-testid="toolbar-zoom-fit"
                  title="Full Extent Zoom (Shift+Z)"
                  aria-label="Fit Timeline to Window"
                  onClick={() => {
                    const w = timelineScrollRef.current?.clientWidth || 720;
                    if (onFitZoom) onFitZoom(w);
                    else onSetZoom(48);
                  }}
                >
                  <Maximize2 size={11} />
                </button>
                <button
                  type="button"
                  className="cut-desk-tl-mini-icon-btn"
                  data-testid="toolbar-zoom-out"
                  title="Zoom Out (-)"
                  aria-label="Zoom out timeline"
                  onClick={() => onSetZoom(Math.max(24, zoom - 12))}
                >
                  <ZoomOut size={11} />
                </button>
                <input
                  type="range"
                  min={24}
                  max={140}
                  step={4}
                  value={zoom}
                  aria-label="Timeline Zoom"
                  data-testid="toolbar-zoom-slider"
                  className="cut-desk-range"
                  style={{ width: 76 }}
                  onChange={(e) => onSetZoom(Number(e.target.value))}
                />
                <button
                  type="button"
                  className="cut-desk-tl-mini-icon-btn"
                  data-testid="toolbar-zoom-in"
                  title="Zoom In (+)"
                  aria-label="Zoom in timeline"
                  onClick={() => onSetZoom(Math.min(140, zoom + 12))}
                >
                  <ZoomIn size={11} />
                </button>
              </div>

              {/* RIGHT ZONE: Audio Output Level Meter Bar + Mute + DIM + Collapse */}
              <div className="cut-desk-tl-toolbar-group">
                {(() => {
                  const peak = effectiveMasterMuted
                    ? 0
                    : Math.min(
                        1,
                        Math.max(meterLevels.V1 ?? 0, meterLevels.A1 ?? 0, meterLevels.A2 ?? 0) *
                          (monitorDimmed ? 0.35 : 1),
                      );
                  const meterPct = Math.round(
                    (shuttleRate !== 0 ? Math.max(0.12, peak) : peak) * 100,
                  );
                  return (
                    <div className="cut-desk-tl-audio-out" data-testid="timeline-audio-meter">
                      <button
                        type="button"
                        className={`cut-desk-tl-mini-icon-btn ${effectiveMasterMuted ? 'active' : ''}`}
                        title={effectiveMasterMuted ? 'Unmute Monitor Output' : 'Mute Monitor Output'}
                        aria-label="Toggle Monitor Mute"
                        onClick={handleMasterMuteToggle}
                      >
                        {effectiveMasterMuted ? <VolumeX size={12} /> : <Volume2 size={12} />}
                      </button>
                      <div className="cut-desk-tl-meter-track" title="Master Audio Output Level">
                        <div
                          className={`cut-desk-tl-meter-fill ${meterPct > 86 ? 'hot' : meterPct > 68 ? 'warm' : ''}`}
                          style={{ width: `${meterPct}%` }}
                        />
                      </div>
                      <button
                        type="button"
                        className={`cut-desk-tl-dim-btn ${monitorDimmed ? 'active' : ''}`}
                        data-testid="toolbar-dim-btn"
                        aria-pressed={monitorDimmed}
                        title="DIM Audio Monitor (-20 dB)"
                        onClick={() => {
                          setMonitorDimmed((prev) => {
                            const next = !prev;
                            handleMasterGainChange(next ? -18 : 0);
                            return next;
                          });
                        }}
                      >
                        DIM
                      </button>
                    </div>
                  );
                })()}
                <span className="cut-desk-tl-sep" />
                <button
                  type="button"
                  className={`cut-desk-tl-icon-btn ${timelineCollapsed ? 'active' : ''}`}
                  data-testid="timeline-collapse-toggle"
                  aria-expanded={!timelineCollapsed}
                  title={timelineCollapsed ? 'Expand Timeline Dock' : 'Collapse Timeline Dock'}
                  aria-label={timelineCollapsed ? 'Expand Timeline Dock' : 'Collapse Timeline Dock'}
                  onClick={() => setTimelineCollapsed((c) => !c)}
                >
                  {timelineCollapsed ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                </button>
              </div>
            </div>

            {/* + Add Track Dropdown (Video / Audio) */}
            {addTrackMenuOpen && (
              <div
                className="cut-desk-tl-popover"
                data-testid="add-track-dropdown"
                role="menu"
                style={{ left: 8, top: 36, width: 210 }}
              >
                <div className="cut-desk-tl-popover-head">
                  <span>Add Track</span>
                  <button
                    type="button"
                    className="cut-desk-tl-mini-icon-btn"
                    aria-label="Close Add Track menu"
                    onClick={() => setAddTrackMenuOpen(false)}
                  >
                    <X size={11} />
                  </button>
                </div>
                <button
                  type="button"
                  className="cut-desk-tl-popover-item"
                  data-testid="add-track-video"
                  onClick={() => {
                    onAddTrack?.('video');
                    setAddTrackMenuOpen(false);
                  }}
                >
                  <Film size={12} style={{ color: '#5eead4' }} />
                  <span>Add Video Track ({nextVideoTrackLabel})</span>
                </button>
                <button
                  type="button"
                  className="cut-desk-tl-popover-item"
                  data-testid="add-track-audio"
                  onClick={() => {
                    onAddTrack?.('audio');
                    setAddTrackMenuOpen(false);
                  }}
                >
                  <Music size={12} style={{ color: '#4ade80' }} />
                  <span>Add Audio Track ({nextAudioTrackLabel})</span>
                </button>
              </div>
            )}

            {/* Settings Gear Popover */}
            {trackSettingsId !== null && (
              <div
                className="cut-desk-tl-popover"
                data-testid="track-settings-popover"
                role="dialog"
                aria-label="Track Settings"
                style={{ left: 42, top: 36, width: 244 }}
              >
                <div className="cut-desk-tl-popover-head">
                  <span>Track Settings</span>
                  <button
                    type="button"
                    className="cut-desk-tl-mini-icon-btn"
                    aria-label="Close Track Settings"
                    onClick={() => setTrackSettingsId(null)}
                  >
                    <X size={11} />
                  </button>
                </div>
                <div className="cut-desk-tl-popover-row">
                  <span className="cut-desk-tl-popover-label">Track</span>
                  <select
                    aria-label="Select track for settings"
                    className="cut-desk-field-select"
                    value={trackSettingsId}
                    onChange={(e) => setTrackSettingsId(e.target.value)}
                  >
                    {orderedTracks.map((tid) => (
                      <option key={tid} value={tid}>
                        {tid}
                      </option>
                    ))}
                  </select>
                </div>
                <div className="cut-desk-tl-popover-row">
                  <span className="cut-desk-tl-popover-label">Row Size</span>
                  <div style={{ display: 'flex', gap: 4 }}>
                    {(['S', 'M', 'L'] as const).map((preset) => (
                      <button
                        key={preset}
                        type="button"
                        className="cut-desk-mini-btn"
                        onClick={() => {
                          if (onApplyTrackHeightPreset) {
                            onApplyTrackHeightPreset(preset);
                          } else if (onSetTrackRowHeight) {
                            const fallback =
                              (TRACK_HEIGHT_PRESETS[preset] as Record<string, number>)[
                                trackSettingsId
                              ] ?? (preset === 'S' ? 42 : preset === 'L' ? 68 : 50);
                            onSetTrackRowHeight(trackSettingsId, fallback);
                          }
                        }}
                      >
                        {preset}
                      </button>
                    ))}
                  </div>
                </div>
                <div className="cut-desk-tl-popover-row">
                  <span className="cut-desk-tl-popover-label">Lock Track</span>
                  <button
                    type="button"
                    className={`cut-desk-mini-btn ${lockedTracks[trackSettingsId] ? 'active' : ''}`}
                    onClick={() => onToggleLockTrack?.(trackSettingsId)}
                  >
                    {lockedTracks[trackSettingsId] ? (
                      <>
                        <Lock size={10} /> Locked
                      </>
                    ) : (
                      <>
                        <Unlock size={10} /> Unlocked
                      </>
                    )}
                  </button>
                </div>
                {onReorderTracks && trackSettingsId !== 'SUB1' && (() => {
                  const isVid = trackSettingsId.startsWith('V');
                  const group = orderedTracks.filter((t) =>
                    isVid ? t.startsWith('V') : t.startsWith('A') || (t.startsWith('S') && t !== 'SUB1'),
                  );
                  const pos = group.indexOf(trackSettingsId);
                  const moveTrack = (dir: -1 | 1) => {
                    const nextPos = pos + dir;
                    if (pos < 0 || nextPos < 0 || nextPos >= group.length) return;
                    const nextGroup = [...group];
                    const [item] = nextGroup.splice(pos, 1);
                    nextGroup.splice(nextPos, 0, item);
                    const nextFull = orderedTracks.map((t) => {
                      const gi = group.indexOf(t);
                      return gi >= 0 ? nextGroup[gi] : t;
                    });
                    onRecordHistory?.();
                    onReorderTracks(nextFull);
                  };
                  return (
                    <div className="cut-desk-tl-popover-row">
                      <span className="cut-desk-tl-popover-label">Reorder</span>
                      <div style={{ display: 'flex', gap: 4 }}>
                        <button
                          type="button"
                          data-testid="track-reorder-up"
                          className="cut-desk-mini-btn"
                          disabled={pos <= 0}
                          onClick={() => moveTrack(-1)}
                        >
                          <ChevronUp size={10} /> Up
                        </button>
                        <button
                          type="button"
                          data-testid="track-reorder-down"
                          className="cut-desk-mini-btn"
                          disabled={pos < 0 || pos >= group.length - 1}
                          onClick={() => moveTrack(1)}
                        >
                          <ChevronDown size={10} /> Down
                        </button>
                      </div>
                    </div>
                  );
                })()}
                {extraById.has(trackSettingsId) && onRemoveTrack && (
                  <button
                    type="button"
                    className="cut-desk-tl-popover-item danger"
                    onClick={() => {
                      onRemoveTrack(trackSettingsId);
                      setTrackSettingsId(null);
                    }}
                  >
                    <Trash2 size={12} />
                    <span>Delete Track {trackSettingsId}</span>
                  </button>
                )}
              </div>
            )}
          </div>

          {/* Timeline Main Body (hidden when collapsed) */}
          {!timelineCollapsed && (
            <div className="cut-desk-tl-main">
              {/* Left Track Headers (DaVinci Resolve Style: Prominent Timecode + Track Rows) */}
              <div className="cut-desk-tl-headers">
                <div
                  className="cut-desk-tl-ruler-head cut-desk-mono"
                  data-testid="timeline-timecode-readout"
                  title="Current Playhead Timecode (SMPTE 30fps)"
                >
                  {fmtResolveTimecode(playhead)}
                </div>

                <div
                  ref={headersScrollRef}
                  className="cut-desk-tl-headers-scroll"
                  onScroll={(e) => {
                    if (timelineScrollRef.current) {
                      timelineScrollRef.current.scrollTop = e.currentTarget.scrollTop;
                    }
                  }}
                >
                  {orderedTracks.map((trackId) => {
                    const rowH = getRowHeight(trackId);
                    const ex = extraById.get(trackId);
                    const isSub = trackId === 'SUB1';
                    const isVideo = trackId.startsWith('V');
                    const badgeClass = isSub
                      ? 'sub'
                      : trackId === 'V1'
                        ? 'v1'
                        : isVideo
                          ? 'v2'
                          : trackId === 'A1' || ex?.kind === 'audio'
                            ? 'a1'
                            : 'a2';
                    const trackTitle = isSub
                      ? 'Subtitles'
                      : isVideo
                        ? `Video ${trackId.slice(1)}`
                        : `Audio ${trackId.slice(1)}`;
                    const clipCount = isSub
                      ? captionCues.length
                      : isVideo
                        ? getVideoClipsForTrack(trackId).length +
                          (trackId === 'V2' ? v2NonVideoItems.length : 0)
                        : getAudioClipsForTrack(trackId).length;
                    const clipCountLabel = `${clipCount} ${clipCount === 1 ? 'Clip' : 'Clips'}`;
                    const isLocked = Boolean(lockedTracks[trackId]);

                    return (
                      <div
                        key={trackId}
                        data-testid={`track-header-${trackId}`}
                        className={`cut-desk-tl-track-head ${badgeClass} ${isLocked ? 'locked' : ''}`}
                        style={{ height: rowH }}
                      >
                        <div className="cut-desk-tl-track-row-top">
                          <span className={`cut-desk-tl-track-badge ${badgeClass}`}>
                            {trackId}
                          </span>
                          <div className="cut-desk-tl-ms-group">
                            {!isSub && onToggleLockTrack && (
                              <button
                                type="button"
                                className={`cut-desk-ms-btn ${isLocked ? 'locked' : ''}`}
                                title={isLocked ? `Unlock ${trackId}` : `Lock ${trackId}`}
                                aria-label={`Toggle lock for ${trackId}`}
                                onClick={() => onToggleLockTrack(trackId)}
                              >
                                {isLocked ? <Lock size={9} /> : <Unlock size={9} />}
                              </button>
                            )}
                            {isSub ? (
                              <>
                                <button
                                  type="button"
                                  className="cut-desk-ms-btn"
                                  title="Add subtitle at playhead"
                                  aria-label="Add subtitle on SUB1"
                                  onClick={() => {
                                    setLeftCollapsed(false);
                                    setLeftTab('index');
                                    onAddCaptionCue?.();
                                  }}
                                >
                                  <Plus size={10} />
                                </button>
                                <button
                                  type="button"
                                  className="cut-desk-ms-btn"
                                  title={captionsVisible ? 'Hide SUB1' : 'Show SUB1'}
                                  aria-label="Toggle SUB1 visibility"
                                  onClick={() => onToggleCaptionsVisible?.()}
                                >
                                  {captionsVisible ? <Eye size={10} /> : <EyeOff size={10} />}
                                </button>
                              </>
                            ) : (
                              <button
                                type="button"
                                className="cut-desk-ms-btn"
                                title={`Expand / collapse ${trackId} height`}
                                aria-label={`Toggle height for ${trackId}`}
                                onClick={() => toggleExpandRow(trackId)}
                              >
                                <ChevronsUpDown size={9} />
                              </button>
                            )}

                            {trackId === 'V2' && (
                              <button
                                type="button"
                                className="cut-desk-ms-btn"
                                title={v2Visible ? 'Hide V2' : 'Show V2'}
                                aria-label="Toggle V2 visibility"
                                onClick={onToggleV2Visible}
                              >
                                {v2Visible ? <Eye size={9} /> : <EyeOff size={9} />}
                              </button>
                            )}
                            {trackId === 'V1' && (
                              <button
                                type="button"
                                className={`cut-desk-ms-btn ${channels.V1.muted ? 'muted' : ''}`}
                                title="Mute V1 Audio"
                                onClick={() =>
                                  onUpdateChannel('V1', { muted: !channels.V1.muted })
                                }
                              >
                                M
                              </button>
                            )}
                            {trackId === 'A1' && (
                              <>
                                <button
                                  type="button"
                                  className={`cut-desk-ms-btn ${channels.A1.solo ? 'solo' : ''}`}
                                  title="Solo A1"
                                  onClick={() =>
                                    onUpdateChannel('A1', { solo: !channels.A1.solo })
                                  }
                                >
                                  S
                                </button>
                                <button
                                  type="button"
                                  className={`cut-desk-ms-btn ${channels.A1.muted ? 'muted' : ''}`}
                                  title="Mute A1"
                                  onClick={() =>
                                    onUpdateChannel('A1', { muted: !channels.A1.muted })
                                  }
                                >
                                  M
                                </button>
                                <span className="cut-desk-tl-ch-tag">2.0</span>
                              </>
                            )}
                            {trackId === 'A2' && (
                              <>
                                <button
                                  type="button"
                                  className={`cut-desk-ms-btn ${channels.A2.solo ? 'solo' : ''}`}
                                  title="Solo A2"
                                  onClick={() =>
                                    onUpdateChannel('A2', { solo: !channels.A2.solo })
                                  }
                                >
                                  S
                                </button>
                                <button
                                  type="button"
                                  className={`cut-desk-ms-btn ${channels.A2.muted ? 'muted' : ''}`}
                                  title="Mute A2"
                                  onClick={() =>
                                    onUpdateChannel('A2', { muted: !channels.A2.muted })
                                  }
                                >
                                  M
                                </button>
                                <span className="cut-desk-tl-ch-tag">2.0</span>
                              </>
                            )}
                            {ex && onToggleExtraTrackHidden && (
                              <button
                                type="button"
                                className="cut-desk-ms-btn"
                                title={hiddenTracks[trackId] ? `Show ${trackId}` : `Hide ${trackId}`}
                                aria-label={`Toggle ${trackId} visibility`}
                                onClick={() => onToggleExtraTrackHidden(trackId)}
                              >
                                {hiddenTracks[trackId] ? <EyeOff size={9} /> : <Eye size={9} />}
                              </button>
                            )}
                          </div>
                        </div>
                        <div className="cut-desk-tl-track-row-bottom">
                          <span className="cut-desk-tl-track-name">{trackTitle}</span>
                          <span className="cut-desk-tl-track-sub">{clipCountLabel}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Scrollable Multi-Track Canvas (Both X & Y scrollable, synced with headers) */}
              <div
                ref={timelineScrollRef}
                className="cut-desk-tl-scroll"
                onScroll={(e) => {
                  if (headersScrollRef.current) {
                    headersScrollRef.current.scrollTop = e.currentTarget.scrollTop;
                  }
                }}
              >
                <div className="cut-desk-tl-canvas" style={{ width: timelineCanvasWidth }}>
                  {/* Sticky Time Ruler + Markers */}
                  <div
                    className="cut-desk-tl-ruler"
                    onPointerDown={(e) => {
                      scrubFromClientX(e.clientX);
                      const onMove = (ev: PointerEvent) => scrubFromClientX(ev.clientX);
                      const onUp = () => {
                        window.removeEventListener('pointermove', onMove);
                        window.removeEventListener('pointerup', onUp);
                      };
                      window.addEventListener('pointermove', onMove);
                      window.addEventListener('pointerup', onUp);
                    }}
                  >
                    {rulerTicks.map((t) => (
                      <div
                        key={t}
                        className="cut-desk-tl-tick cut-desk-mono"
                        style={{ left: t * pxPerSec }}
                      >
                        {fmtResolveTimecode(t)}
                      </div>
                    ))}
                    {markers.map((mk) => (
                      <div
                        key={mk.id}
                        title={`${mk.label} (${fmtResolveTimecode(mk.time)})`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onSetPlayhead(mk.time);
                        }}
                        style={{
                          position: 'absolute',
                          left: mk.time * pxPerSec - 4,
                          top: 2,
                          width: 8,
                          height: 12,
                          background: mk.color || '#38bdf8',
                          clipPath: 'polygon(0 0, 100% 0, 100% 65%, 50% 100%, 0 65%)',
                          cursor: 'pointer',
                          zIndex: 6,
                        }}
                      />
                    ))}
                  </div>

                  {/* Auto-Create Video Track Drop Indicator */}
                  {dragDropHint === '__CREATE_VIDEO__' && (
                    <div className="cut-desk-tl-create-banner video">
                      Drop to create new video track ({nextVideoTrackLabel})
                    </div>
                  )}

                  {/* Strictly Ordered Lanes: SUB1 -> V3..V1 -> A1..A3+ */}
                  {orderedTracks.map((trackId) => {
                    const rowH = getRowHeight(trackId);
                    const isLocked = Boolean(lockedTracks[trackId]) || positionLock;
                    const isDropTarget = dragDropHint === trackId;

                    // 1. DEDICATED SUBTITLE TRACK (SUB1)
                    if (trackId === 'SUB1') {
                      return (
                        <div
                          key={trackId}
                          data-testid="track-lane-SUB1"
                          data-track-lane-id="SUB1"
                          className="cut-desk-tl-lane sub"
                          style={{ height: rowH, opacity: captionsVisible ? 1 : 0.4 }}
                        >
                          {captionCues.map((cue) => {
                            const dur = Math.max(0.3, cue.end - cue.start);
                            const widthPx = Math.max(42, dur * pxPerSec);
                            const isSel = selectedCueId === cue.id;
                            return (
                              <div
                                key={cue.id}
                                data-testid={`subtitle-block-${cue.id}`}
                                className={`cut-desk-tl-clip sub ${isSel ? 'selected' : ''}`}
                                style={{ left: cue.start * pxPerSec, width: widthPx }}
                                onPointerDown={(e) => startSubtitleDrag(e, cue, 'move')}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedCueId(cue.id);
                                  onSetPlayhead(Number((cue.start + 0.05).toFixed(2)));
                                }}
                                onDoubleClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedCueId(cue.id);
                                  setLeftCollapsed(false);
                                  setLeftTab('index');
                                }}
                              >
                                <div
                                  className="cut-desk-tl-trim left"
                                  title="Trim subtitle start"
                                  onPointerDown={(e) => startSubtitleDrag(e, cue, 'trim-left')}
                                />
                                <div className="cut-desk-tl-sub-body">
                                  <Subtitles size={10} style={{ flexShrink: 0, opacity: 0.85 }} />
                                  <span className="cut-desk-tl-sub-text">{cue.text}</span>
                                </div>
                                <div
                                  className="cut-desk-tl-trim right"
                                  title="Trim subtitle end"
                                  onPointerDown={(e) => startSubtitleDrag(e, cue, 'trim-right')}
                                />
                              </div>
                            );
                          })}
                        </div>
                      );
                    }

                    // 2. VIDEO TRACKS (V3 -> V2 -> V1) — Smooth 2D Dragging + Unified FX & Title Drop
                    if (trackId.startsWith('V')) {
                      const storageTrack: 'V1' | 'V2' = trackId === 'V1' ? 'V1' : 'V2';
                      const laneVideoClips = getVideoClipsForTrack(trackId);
                      const laneCls = trackId === 'V1' ? 'v1' : 'v2';
                      const laneHidden =
                        (trackId === 'V2' && !v2Visible) || Boolean(hiddenTracks[trackId]);

                      return (
                        <div
                          key={trackId}
                          data-testid={`track-lane-${trackId}`}
                          data-track-lane-id={trackId}
                          className={`cut-desk-tl-lane ${laneCls} ${isDropTarget ? 'drop-target' : ''}`}
                          style={{ height: rowH, opacity: laneHidden ? 0.35 : 1 }}
                          onDragOver={(e) => {
                            const activeFx = getActiveCutDragPayload();
                            const isTitleDrag =
                              activeFx?.kind === 'title' ||
                              (e.dataTransfer.types.includes(GLEEDWAVE_FX_MIME) && !activeFx);
                            if (
                              e.dataTransfer.types.includes('application/x-gleedwave-media') ||
                              isTitleDrag
                            ) {
                              e.preventDefault();
                              e.dataTransfer.dropEffect = 'copy';
                              if (dragDropHint !== trackId) setDragDropHint(trackId);
                            }
                          }}
                          onDragLeave={() => {
                            if (dragDropHint === trackId) setDragDropHint(null);
                          }}
                          onDrop={(e) => {
                            setDragDropHint(null);
                            const scroller = timelineScrollRef.current;
                            const rect = scroller?.getBoundingClientRect();
                            const dropTime =
                              rect && scroller
                                ? Math.max(0, (e.clientX - rect.left + scroller.scrollLeft) / pxPerSec)
                                : playhead;

                            // Handle Title card drop onto Video track
                            const fxPayload = readCutDragPayload(e.dataTransfer);
                            if (fxPayload && fxPayload.kind === 'title') {
                              e.preventDefault();
                              e.stopPropagation();
                              setActiveCutDragPayload(null);
                              onAddTitlePreset?.(fxPayload.clip, fxPayload.label, dropTime);
                              setRightCollapsed(false);
                              setInspectorTab('video');
                              return;
                            }

                            const assetId = e.dataTransfer.getData('application/x-gleedwave-media');
                            if (!assetId) return;
                            e.preventDefault();
                            const asset = mediaBinById.get(assetId);
                            if (!asset || asset.kind === 'audio') return;
                            if (onDropMediaToTrack) {
                              onDropMediaToTrack(asset, trackId, dropTime);
                            } else {
                              onAddAssetToTimeline(asset, trackId === 'V1' ? 'V1' : 'V2');
                            }
                          }}
                        >
                          {laneVideoClips.map((clip) => {
                            const asset = mediaBinById.get(clip.mediaId);
                            const thumbs = asset?.thumbnails ?? [];
                            const widthPx = Math.max(52, clip.duration * pxPerSec);
                            const key = clipKey(storageTrack, clip.id);
                            const isSel = selectedKeys.includes(key);
                            const repeatCount = Math.max(1, Math.min(18, Math.ceil(widthPx / 54)));
                            const activeFxCount = (clip.effects ?? []).filter((fx) => fx.enabled).length;
                            const hoverState =
                              fxHoverTarget && fxHoverTarget.clipId === clip.id ? fxHoverTarget : null;

                            return (
                              <div
                                key={clip.id}
                                data-testid={`timeline-clip-${clip.id}`}
                                data-clip-track={trackId}
                                data-clip-kind="video"
                                className={`cut-desk-tl-clip ${laneCls} ${isSel ? 'selected' : ''} ${
                                  clip.disabled ? 'disabled' : ''
                                } ${draggingClipId === clip.id ? 'dragging' : ''} ${
                                  hoverState
                                    ? hoverState.compatible
                                      ? 'fx-drop-valid'
                                      : 'fx-drop-invalid'
                                    : ''
                                }`}
                                style={{ left: clip.start * pxPerSec, width: widthPx }}
                                onPointerDown={(e) => {
                                  if (e.button === 2) return;
                                  if (positionLock) {
                                    onSelectKeys([key]);
                                    return;
                                  }
                                  startClip2DDrag(e, 'video', trackId, storageTrack, clip);
                                }}
                                onClick={(e) => {
                                  if (timelineTool === 'blade') {
                                    const rect = e.currentTarget.getBoundingClientRect();
                                    const rel = (e.clientX - rect.left) / pxPerSec;
                                    onSplitAtTime(Number((clip.start + rel).toFixed(2)));
                                  } else {
                                    onSelectKeys([key]);
                                  }
                                }}
                                onContextMenu={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  if (!isSel) onSelectKeys([key]);
                                  const hasAudio =
                                    clip.kind === 'video' &&
                                    !clip.audioDetached &&
                                    (asset?.hasAudio !== false);
                                  setClipContextMenu({
                                    x: e.clientX,
                                    y: e.clientY,
                                    clipId: clip.id,
                                    storageTrack,
                                    displayTrack: trackId,
                                    clipKind: 'video',
                                    clipName: clip.name,
                                    hasAudio,
                                    isEnabled: !clip.disabled,
                                    isLinked: Boolean(clip.linkedGroupId),
                                    canLink:
                                      Boolean(clip.linkedGroupId) || linkToggleState !== 'disabled',
                                    canCompound: Boolean(onCreateCompoundClip),
                                    hasAttributesToRemove: Boolean(
                                      activeFxCount > 0 ||
                                        clip.colorPresetId ||
                                        clip.transitionIn !== 'none' ||
                                        clip.speed !== 1 ||
                                        clip.opacity < 1,
                                    ),
                                    currentColor: clip.clipColor,
                                  });
                                }}
                                onDragOver={(e) => {
                                  const payload = getActiveCutDragPayload();
                                  const hasFxMime = e.dataTransfer.types.includes(GLEEDWAVE_FX_MIME);
                                  if (!payload && !hasFxMime) return;
                                  e.stopPropagation();
                                  const compatible = payload
                                    ? isCutDragCompatibleWithClip(payload, 'video')
                                    : true;
                                  if (compatible) {
                                    e.preventDefault();
                                    e.dataTransfer.dropEffect = 'copy';
                                  } else {
                                    e.dataTransfer.dropEffect = 'none';
                                  }
                                  if (
                                    !fxHoverTarget ||
                                    fxHoverTarget.clipId !== clip.id ||
                                    fxHoverTarget.compatible !== compatible
                                  ) {
                                    setFxHoverTarget({
                                      clipId: clip.id,
                                      compatible,
                                      label: payload?.label ?? 'Effect',
                                    });
                                  }
                                }}
                                onDragLeave={(e) => {
                                  if (e.currentTarget.contains(e.relatedTarget as Node)) return;
                                  if (fxHoverTarget?.clipId === clip.id) {
                                    setFxHoverTarget(null);
                                  }
                                }}
                                onDrop={(e) => {
                                  const payload = readCutDragPayload(e.dataTransfer);
                                  setFxHoverTarget(null);
                                  setActiveCutDragPayload(null);
                                  if (!payload) return;
                                  e.stopPropagation();
                                  if (!isCutDragCompatibleWithClip(payload, 'video')) return;
                                  e.preventDefault();
                                  onSelectKeys([key]);
                                  if (payload.kind === 'effect') {
                                    if (onApplyEffectToClip) {
                                      onApplyEffectToClip(
                                        storageTrack,
                                        clip.id,
                                        payload.id,
                                        payload.defaultParams.intensity,
                                      );
                                    } else {
                                      onToggleEffect?.(payload.id);
                                    }
                                    setRightCollapsed(false);
                                    setInspectorTab('color');
                                  } else if (payload.kind === 'transition') {
                                    if (onApplyTransitionToClip) {
                                      onApplyTransitionToClip(
                                        storageTrack,
                                        clip.id,
                                        payload.id,
                                        payload.defaultParams.duration,
                                      );
                                    } else {
                                      onPatchV1(
                                        clip.id,
                                        {
                                          transitionIn: payload.id,
                                          transitionDuration: payload.defaultParams.duration,
                                        },
                                        true,
                                      );
                                    }
                                    setRightCollapsed(false);
                                    setInspectorTab('video');
                                  } else if (payload.kind === 'filter') {
                                    if (onApplyFilterToClip) {
                                      onApplyFilterToClip(
                                        storageTrack,
                                        clip.id,
                                        payload.defaultParams.grade,
                                        payload.label,
                                      );
                                    } else {
                                      onRecordHistory?.();
                                      onPatchV1Color(clip.id, payload.defaultParams.grade, false);
                                    }
                                    setRightCollapsed(false);
                                    setInspectorTab('color');
                                  }
                                }}
                              >
                                <div
                                  className="cut-desk-tl-trim left"
                                  title="Drag to trim In point"
                                  onPointerDown={(e) =>
                                    startClipTrim(e, storageTrack, clip, 'left', isLocked)
                                  }
                                />

                                {/* Filmstrip Thumbnail Body */}
                                <div className="cut-desk-tl-filmstrip">
                                  {Array.from({ length: repeatCount }).map((_, idx) => {
                                    const src = thumbs.length > 0 ? thumbs[idx % thumbs.length] : '';
                                    return src ? (
                                      <img key={idx} src={src} alt="" draggable={false} />
                                    ) : null;
                                  })}
                                  {clip.transitionIn !== 'none' && (
                                    <span className="cut-desk-tl-tr-badge" title={`Transition: ${clip.transitionIn}`}>
                                      {clip.transitionIn}
                                    </span>
                                  )}
                                </div>

                                {/* Blue Resolve-Style Bottom Footer Bar */}
                                <div
                                  className="cut-desk-tl-clip-footer video"
                                  style={
                                    clip.clipColor
                                      ? { background: clip.clipColor }
                                      : undefined
                                  }
                                >
                                  {activeFxCount > 0 && (
                                    <button
                                      type="button"
                                      className="cut-desk-tl-fx-badge"
                                      data-testid={`clip-fx-badge-${clip.id}`}
                                      title={`${activeFxCount} effect(s) applied — click to inspect`}
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        onSelectKeys([key]);
                                        setRightCollapsed(false);
                                        setInspectorTab('color');
                                      }}
                                    >
                                      fx
                                    </button>
                                  )}
                                  {clip.linkedGroupId && (
                                    <Link2 size={10} className="cut-desk-tl-link-ico" />
                                  )}
                                  <span className="cut-desk-tl-clip-name">{clip.name}</span>
                                  <span className="cut-desk-tl-clip-dur cut-desk-mono">
                                    {fmtClipDurationTc(clip.duration)}
                                  </span>
                                </div>

                                {/* Drop Overlay Hint */}
                                {hoverState && (
                                  <div
                                    className={`cut-desk-tl-drop-overlay ${
                                      hoverState.compatible ? 'valid' : 'invalid'
                                    }`}
                                    data-testid={`clip-drop-overlay-${clip.id}`}
                                  >
                                    {hoverState.compatible
                                      ? `Drop to apply ${hoverState.label}`
                                      : 'Audio FX requires an Audio clip'}
                                  </div>
                                )}

                                <div
                                  className="cut-desk-tl-trim right"
                                  title="Drag to trim Out point"
                                  onPointerDown={(e) =>
                                    startClipTrim(e, storageTrack, clip, 'right', isLocked)
                                  }
                                />
                              </div>
                            );
                          })}

                          {/* Render titles/graphic overlays on V2 */}
                          {trackId === 'V2' &&
                            v2NonVideoItems.map((item) => (
                              <div
                                key={item.id}
                                data-testid={`timeline-title-clip-${item.id}`}
                                className={`cut-desk-tl-clip v2 ${selectedKeys.includes(item.key) ? 'selected' : ''}`}
                                style={{
                                  left: item.start * pxPerSec,
                                  width: Math.max(36, item.duration * pxPerSec),
                                }}
                                onClick={() => {
                                  onSelectKeys([item.key]);
                                  setRightCollapsed(false);
                                  setRightUtilityTab('inspector');
                                  setInspectorTab('video');
                                }}
                              >
                                <div className="cut-desk-tl-clip-footer video">
                                  <span className="cut-desk-tl-clip-name">{item.label}</span>
                                </div>
                              </div>
                            ))}
                        </div>
                      );
                    }

                    // 3. AUDIO TRACKS (A1 -> A2 -> A3+) — Smooth 2D Dragging + High-DPI Waveform + Unified Audio FX Drop
                    const audioStorage: 'A1' | 'A2' = trackId === 'A2' ? 'A2' : 'A1';
                    const laneAudioClips = getAudioClipsForTrack(trackId);
                    const audioCls = trackId === 'A2' ? 'a2' : 'a1';

                    return (
                      <div
                        key={trackId}
                        data-testid={`track-lane-${trackId}`}
                        data-track-lane-id={trackId}
                        className={`cut-desk-tl-lane ${audioCls} ${isDropTarget ? 'drop-target' : ''}`}
                        style={{
                          height: rowH,
                          opacity: hiddenTracks[trackId] ? 0.35 : 1,
                        }}
                        onDragOver={(e) => {
                          if (e.dataTransfer.types.includes('application/x-gleedwave-media')) {
                            e.preventDefault();
                            e.dataTransfer.dropEffect = 'copy';
                            if (dragDropHint !== trackId) setDragDropHint(trackId);
                          }
                        }}
                        onDragLeave={() => {
                          if (dragDropHint === trackId) setDragDropHint(null);
                        }}
                        onDrop={(e) => {
                          const assetId = e.dataTransfer.getData('application/x-gleedwave-media');
                          setDragDropHint(null);
                          if (!assetId) return;
                          e.preventDefault();
                          const asset = mediaBinById.get(assetId);
                          if (!asset || asset.kind !== 'audio') return;
                          const scroller = timelineScrollRef.current;
                          const rect = scroller?.getBoundingClientRect();
                          const dropTime =
                            rect && scroller
                              ? Math.max(0, (e.clientX - rect.left + scroller.scrollLeft) / pxPerSec)
                              : playhead;
                          if (onDropMediaToTrack) {
                            onDropMediaToTrack(asset, trackId, dropTime);
                          } else {
                            onAddAssetToTimeline(asset, trackId === 'A2' ? 'A2' : 'A1');
                          }
                        }}
                      >
                        {laneAudioClips.map((clip) => {
                          const asset = mediaBinById.get(clip.mediaId);
                          const wave = asset?.waveform?.length
                            ? asset.waveform
                            : [0.24, 0.68, 0.48, 0.92, 0.38, 0.75, 0.62, 0.31, 0.84, 0.52, 0.71, 0.4];
                          const widthPx = Math.max(48, clip.duration * pxPerSec);
                          const key = clipKey(audioStorage, clip.id);
                          const isSel = selectedKeys.includes(key);
                          const hasAudioFx = Boolean(
                            (clip.audioEffects ?? []).some((fx) => fx.enabled) ||
                              clip.compressor ||
                              clip.noiseReduction ||
                              clip.autoDuck ||
                              (clip.voiceEffect && clip.voiceEffect !== 'none') ||
                              clip.eqLow ||
                              clip.eqMid ||
                              clip.eqHigh,
                          );
                          const hoverState =
                            fxHoverTarget && fxHoverTarget.clipId === clip.id ? fxHoverTarget : null;

                          return (
                            <div
                              key={clip.id}
                              data-testid={`timeline-clip-${clip.id}`}
                              data-clip-track={trackId}
                              data-clip-kind="audio"
                              className={`cut-desk-tl-clip ${audioCls} ${isSel ? 'selected' : ''} ${
                                clip.disabled ? 'disabled' : ''
                              } ${draggingClipId === clip.id ? 'dragging' : ''} ${
                                hoverState
                                  ? hoverState.compatible
                                    ? 'fx-drop-valid audio'
                                    : 'fx-drop-invalid'
                                  : ''
                              }`}
                              style={{ left: clip.start * pxPerSec, width: widthPx }}
                              onPointerDown={(e) => {
                                if (e.button === 2) return;
                                if (positionLock) {
                                  onSelectKeys([key]);
                                  return;
                                }
                                startClip2DDrag(e, 'audio', trackId, audioStorage, clip);
                              }}
                                onClick={(e) => {
                                  if (timelineTool === 'blade') {
                                    const rect = e.currentTarget.getBoundingClientRect();
                                    const rel = (e.clientX - rect.left) / pxPerSec;
                                    onSplitAtTime(Number((clip.start + rel).toFixed(2)));
                                  } else {
                                    onSelectKeys([key]);
                                    setRightCollapsed(false);
                                    setRightUtilityTab('inspector');
                                    setInspectorTab('audio');
                                  }
                                }}
                              onContextMenu={(e) => {
                                e.preventDefault();
                                e.stopPropagation();
                                if (!isSel) onSelectKeys([key]);
                                setClipContextMenu({
                                  x: e.clientX,
                                  y: e.clientY,
                                  clipId: clip.id,
                                  storageTrack: audioStorage,
                                  displayTrack: trackId,
                                  clipKind: 'audio',
                                  clipName: clip.name,
                                  hasAudio: true,
                                  isEnabled: !clip.disabled,
                                  isLinked: Boolean(clip.linkedGroupId),
                                  canLink:
                                    Boolean(clip.linkedGroupId) || linkToggleState !== 'disabled',
                                  canCompound: Boolean(onCreateCompoundClip),
                                  hasAttributesToRemove: Boolean(
                                    hasAudioFx || clip.speed !== 1 || clip.fadeIn > 0 || clip.fadeOut > 0,
                                  ),
                                  currentColor: clip.clipColor,
                                });
                              }}
                              onDragOver={(e) => {
                                const payload = getActiveCutDragPayload();
                                const hasFxMime = e.dataTransfer.types.includes(GLEEDWAVE_FX_MIME);
                                if (!payload && !hasFxMime) return;
                                e.stopPropagation();
                                const compatible = payload
                                  ? isCutDragCompatibleWithClip(payload, 'audio')
                                  : true;
                                if (compatible) {
                                  e.preventDefault();
                                  e.dataTransfer.dropEffect = 'copy';
                                } else {
                                  e.dataTransfer.dropEffect = 'none';
                                }
                                if (
                                  !fxHoverTarget ||
                                  fxHoverTarget.clipId !== clip.id ||
                                  fxHoverTarget.compatible !== compatible
                                ) {
                                  setFxHoverTarget({
                                    clipId: clip.id,
                                    compatible,
                                    label: payload?.label ?? 'Audio FX',
                                  });
                                }
                              }}
                              onDragLeave={(e) => {
                                if (e.currentTarget.contains(e.relatedTarget as Node)) return;
                                if (fxHoverTarget?.clipId === clip.id) {
                                  setFxHoverTarget(null);
                                }
                              }}
                              onDrop={(e) => {
                                const payload = readCutDragPayload(e.dataTransfer);
                                setFxHoverTarget(null);
                                setActiveCutDragPayload(null);
                                if (!payload) return;
                                e.stopPropagation();
                                if (!isCutDragCompatibleWithClip(payload, 'audio')) return;
                                e.preventDefault();
                                onSelectKeys([key]);
                                if (payload.kind === 'audio-effect') {
                                  const preset: AudioFxPresetMeta = {
                                    id: payload.id,
                                    label: payload.label,
                                    category:
                                      payload.category === 'Voice & Cleanup'
                                        ? 'Voice & Cleanup'
                                        : 'Dynamics & EQ',
                                    desc: '',
                                    clipPatch: payload.defaultParams.clipPatch,
                                    channelPatch: payload.defaultParams.channelPatch,
                                  };
                                  if (onApplyAudioEffectToClip) {
                                    onApplyAudioEffectToClip(audioStorage, clip.id, preset);
                                  } else if (onPatchAudio) {
                                    const prevFx = clip.audioEffects ?? [];
                                    const nextFx = prevFx.some((f) => f.id === preset.id)
                                      ? prevFx.map((f) =>
                                          f.id === preset.id ? { ...f, enabled: true } : f,
                                        )
                                      : [
                                          ...prevFx,
                                          {
                                            id: preset.id,
                                            label: preset.label,
                                            enabled: true,
                                            intensity: 100,
                                          },
                                        ];
                                    onPatchAudio(
                                      audioStorage,
                                      clip.id,
                                      { ...preset.clipPatch, audioEffects: nextFx },
                                      true,
                                    );
                                    if (preset.channelPatch) {
                                      onUpdateChannel(audioStorage, preset.channelPatch);
                                    }
                                  }
                                  setRightCollapsed(false);
                                  setInspectorTab('audio');
                                } else if (payload.kind === 'audio-transition') {
                                  if (onPatchAudio) {
                                    onPatchAudio(
                                      audioStorage,
                                      clip.id,
                                      payload.defaultParams,
                                      true,
                                    );
                                  } else {
                                    onApplyAudioTransition?.(payload.defaultParams, payload.label);
                                  }
                                  setRightCollapsed(false);
                                  setInspectorTab('audio');
                                }
                              }}
                            >
                              <div
                                className="cut-desk-tl-trim left"
                                title="Drag to trim audio In"
                                onPointerDown={(e) =>
                                  startClipTrim(e, audioStorage, clip, 'left', isLocked)
                                }
                              />

                              {/* High-DPI Green Waveform Body */}
                              <div className="cut-desk-tl-wave-wrap">
                                <ClipWaveformCanvas
                                  peaks={wave}
                                  width={widthPx}
                                  height={Math.max(20, rowH - 22)}
                                />
                              </div>

                              {/* Dark-Green Resolve-Style Bottom Footer Bar */}
                              <div
                                className="cut-desk-tl-clip-footer audio"
                                style={
                                  clip.clipColor
                                    ? { background: clip.clipColor }
                                    : undefined
                                }
                              >
                                {hasAudioFx && (
                                  <button
                                    type="button"
                                    className="cut-desk-tl-fx-badge"
                                    data-testid={`clip-fx-badge-${clip.id}`}
                                    title="Audio FX attached — click to inspect"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onSelectKeys([key]);
                                      setRightCollapsed(false);
                                      setInspectorTab('audio');
                                    }}
                                  >
                                    fx
                                  </button>
                                )}
                                {clip.linkedGroupId && (
                                  <Link2 size={10} className="cut-desk-tl-link-ico" />
                                )}
                                <span className="cut-desk-tl-clip-name">{clip.name}</span>
                                <span className="cut-desk-tl-clip-dur cut-desk-mono">
                                  {fmtClipDurationTc(clip.duration)}
                                </span>
                              </div>

                              {/* Drop Overlay Hint */}
                              {hoverState && (
                                <div
                                  className={`cut-desk-tl-drop-overlay ${
                                    hoverState.compatible ? 'valid audio' : 'invalid'
                                  }`}
                                  data-testid={`clip-drop-overlay-${clip.id}`}
                                >
                                  {hoverState.compatible
                                    ? `Drop to apply ${hoverState.label}`
                                    : 'Video FX requires a Video clip'}
                                </div>
                              )}

                              <div
                                className="cut-desk-tl-trim right"
                                title="Drag to trim audio Out"
                                onPointerDown={(e) =>
                                  startClipTrim(e, audioStorage, clip, 'right', isLocked)
                                }
                              />
                            </div>
                          );
                        })}
                      </div>
                    );
                  })}

                  {/* Auto-Create Audio Track Drop Zone below bottom audio track */}
                  <div
                    data-testid="track-drop-create-audio"
                    style={{ minHeight: 28, width: '100%' }}
                    onDragOver={(e) => {
                      if (e.dataTransfer.types.includes('application/x-gleedwave-media')) {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'copy';
                        if (dragDropHint !== '__CREATE_AUDIO__') setDragDropHint('__CREATE_AUDIO__');
                      }
                    }}
                    onDragLeave={() => {
                      if (dragDropHint === '__CREATE_AUDIO__') setDragDropHint(null);
                    }}
                    onDrop={(e) => {
                      const assetId = e.dataTransfer.getData('application/x-gleedwave-media');
                      setDragDropHint(null);
                      if (!assetId) return;
                      e.preventDefault();
                      const asset = mediaBinById.get(assetId);
                      if (!asset || asset.kind !== 'audio') return;
                      const scroller = timelineScrollRef.current;
                      const rect = scroller?.getBoundingClientRect();
                      const dropTime =
                        rect && scroller
                          ? Math.max(0, (e.clientX - rect.left + scroller.scrollLeft) / pxPerSec)
                          : playhead;
                      onDropMediaToTrack?.(asset, '__CREATE_AUDIO__', dropTime);
                    }}
                  >
                    {dragDropHint === '__CREATE_AUDIO__' && (
                      <div className="cut-desk-tl-create-banner audio">
                        Drop to create new audio track ({nextAudioTrackLabel})
                      </div>
                    )}
                  </div>

                  {/* Magnetic Snap Guide Line */}
                  {snapGuideTime !== null && (
                    <div
                      className="cut-desk-snap-guide"
                      style={{ left: snapGuideTime * pxPerSec }}
                      aria-hidden="true"
                    />
                  )}

                  {/* Prominent Red DaVinci Playhead */}
                  <div
                    className="cut-desk-playhead"
                    style={{ left: playhead * pxPerSec }}
                    aria-hidden="true"
                  >
                    <div className="cut-desk-playhead-cap" />
                  </div>
                </div>
              </div>

              {/* Right Edge: Dockable Resolve 21 Compact Audio Mixer */}
              {mixerVisible && (
                <CutMixerPanel
                  channels={channels}
                  meterLevels={meterLevels}
                  masterGainDb={effectiveMasterGainDb}
                  masterMuted={effectiveMasterMuted}
                  isPlaying={shuttleRate !== 0}
                  hasAudio={hasAnyAudio}
                  onUpdateChannel={onUpdateChannel}
                  onChangeMasterGain={handleMasterGainChange}
                  onToggleMasterMute={handleMasterMuteToggle}
                />
              )}
            </div>
          )}
        </section>
      </div>

      {/* Floating DaVinci Resolve–Style Right-Click Clip Context Menu */}
      <ClipContextMenu
        target={clipContextMenu}
        onClose={() => setClipContextMenu(null)}
        onNewCompoundClip={() => onCreateCompoundClip?.()}
        onCopy={() => {
          if (onCopyClip) onCopyClip();
          else onDuplicateSelected?.();
        }}
        onRemoveAttributes={() => {
          if (!clipContextMenu) return;
          if (onRemoveClipAttributes) {
            onRemoveClipAttributes(clipContextMenu.storageTrack, clipContextMenu.clipId);
          } else if (clipContextMenu.clipKind === 'video') {
            onPatchV1(
              clipContextMenu.clipId,
              {
                effects: [],
                color: structuredClone(DEFAULT_COLOR_GRADE),
                colorPresetId: null,
                transitionIn: 'none',
                transitionDuration: 0,
                speed: 1,
                opacity: 1,
              },
              true,
            );
          } else {
            onPatchAudio?.(
              clipContextMenu.storageTrack === 'A2' ? 'A2' : 'A1',
              clipContextMenu.clipId,
              {
                audioEffects: [],
                compressor: false,
                noiseReduction: false,
                autoDuck: false,
                voiceEffect: 'none',
                eqLow: 0,
                eqMid: 0,
                eqHigh: 0,
                fadeIn: 0,
                fadeOut: 0,
              },
              true,
            );
          }
        }}
        onCut={() => {
          if (onCutClip) onCutClip(false);
          else onDeleteSelected();
        }}
        onRippleCut={() => {
          if (onCutClip) onCutClip(true);
          else if (onRippleDeleteSelected) onRippleDeleteSelected();
          else onDeleteSelected();
        }}
        onDeleteSelected={onDeleteSelected}
        onRippleDelete={() => {
          if (onRippleDeleteSelected) onRippleDeleteSelected();
          else onDeleteSelected();
        }}
        onToggleEnableClip={() => {
          if (!clipContextMenu) return;
          const nextDisabled = clipContextMenu.isEnabled;
          if (clipContextMenu.clipKind === 'video') {
            onPatchV1(clipContextMenu.clipId, { disabled: nextDisabled }, true);
          } else {
            onPatchAudio?.(
              clipContextMenu.storageTrack === 'A2' ? 'A2' : 'A1',
              clipContextMenu.clipId,
              { disabled: nextDisabled },
              true,
            );
          }
        }}
        onChangeDuration={() => {
          if (!clipContextMenu) return;
          const clip =
            clipContextMenu.clipKind === 'video'
              ? [...v1Clips, ...v2Clips].find((c) => c.id === clipContextMenu.clipId)
              : [...a1Clips, ...a2Clips].find((c) => c.id === clipContextMenu.clipId);
          if (!clip) return;
          setClipModal({
            kind: 'duration',
            clipId: clip.id,
            storageTrack: clipContextMenu.storageTrack,
            clipKind: clipContextMenu.clipKind,
            clipName: clip.name,
            value: String(Number(clip.duration.toFixed(2))),
          });
        }}
        onChangeSpeed={() => {
          if (!clipContextMenu) return;
          const clip =
            clipContextMenu.clipKind === 'video'
              ? [...v1Clips, ...v2Clips].find((c) => c.id === clipContextMenu.clipId)
              : [...a1Clips, ...a2Clips].find((c) => c.id === clipContextMenu.clipId);
          if (!clip) return;
          setClipModal({
            kind: 'speed',
            clipId: clip.id,
            storageTrack: clipContextMenu.storageTrack,
            clipKind: clipContextMenu.clipKind,
            clipName: clip.name,
            value: String(Math.round(clip.speed * 100)),
          });
        }}
        onOpenRetimeControls={() => {
          setRightCollapsed(false);
          setInspectorTab('video');
        }}
        onNormalizeAudio={() => {
          if (!clipContextMenu) return;
          if (onNormalizeAudioClip) {
            onNormalizeAudioClip(clipContextMenu.storageTrack, clipContextMenu.clipId);
          } else if (clipContextMenu.clipKind === 'audio') {
            onPatchAudio?.(
              clipContextMenu.storageTrack === 'A2' ? 'A2' : 'A1',
              clipContextMenu.clipId,
              { volume: 1.0, compressor: true },
              true,
            );
          } else {
            onPatchV1(clipContextMenu.clipId, { volume: 1.0 }, true);
          }
        }}
        onOpenVoiceCleanup={() => {
          setRightCollapsed(false);
          setInspectorTab('audio');
        }}
        onSetClipColor={(hex) => {
          if (!clipContextMenu) return;
          if (clipContextMenu.clipKind === 'video') {
            onPatchV1(clipContextMenu.clipId, { clipColor: hex }, true);
          } else {
            onPatchAudio?.(
              clipContextMenu.storageTrack === 'A2' ? 'A2' : 'A1',
              clipContextMenu.clipId,
              { clipColor: hex },
              true,
            );
          }
        }}
        onFindInMediaPool={() => {
          if (!clipContextMenu) return;
          setLeftCollapsed(false);
          setLeftTab('media');
          setPanelQuery(clipContextMenu.clipName.replace(/\.[^.]+$/, ''));
        }}
        onOpenClipAttributes={() => {
          if (!clipContextMenu) return;
          const clip =
            clipContextMenu.clipKind === 'video'
              ? [...v1Clips, ...v2Clips].find((c) => c.id === clipContextMenu.clipId)
              : [...a1Clips, ...a2Clips].find((c) => c.id === clipContextMenu.clipId);
          if (!clip) return;
          const asset = mediaBinById.get(clip.mediaId);
          setClipModal({
            kind: 'attributes',
            clipId: clip.id,
            storageTrack: clipContextMenu.storageTrack,
            clipKind: clipContextMenu.clipKind,
            clipName: clip.name,
            value: clip.name,
            meta: {
              start: clip.start,
              duration: clip.duration,
              speed: clip.speed,
              codec: asset?.codec ?? 'H.264 / PCM',
              resolution: asset ? `${asset.width}×${asset.height}` : '1920×1080',
              fps: asset?.fps ?? 30,
            },
          });
        }}
        onToggleLinkClips={() => onToggleLinkSelected?.()}
      />

      {/* Clean Dark Inline Dialog for Duration / Speed / Attributes */}
      {clipModal && (
        <div
          className="cut-desk-modal-backdrop"
          role="dialog"
          aria-modal="true"
          data-testid="clip-action-modal"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setClipModal(null);
          }}
        >
          <div className="cut-desk-modal-card">
            <div className="cut-desk-modal-head">
              <span>
                {clipModal.kind === 'duration'
                  ? 'Change Clip Duration'
                  : clipModal.kind === 'speed'
                    ? 'Change Clip Speed'
                    : 'Clip Attributes'}
              </span>
              <button
                type="button"
                className="cut-desk-tl-mini-icon-btn"
                aria-label="Close dialog"
                onClick={() => setClipModal(null)}
              >
                <X size={12} />
              </button>
            </div>
            <div className="cut-desk-modal-body">
              <div className="cut-desk-modal-sub">{clipModal.clipName}</div>
              {clipModal.kind === 'duration' && (
                <label className="cut-desk-modal-field">
                  <span>Duration (seconds)</span>
                  <input
                    type="number"
                    min={0.2}
                    max={3600}
                    step={0.1}
                    autoFocus
                    value={clipModal.value}
                    onChange={(e) => setClipModal({ ...clipModal, value: e.target.value })}
                  />
                </label>
              )}
              {clipModal.kind === 'speed' && (
                <label className="cut-desk-modal-field">
                  <span>Speed (%) — 25% to 800%</span>
                  <input
                    type="number"
                    min={25}
                    max={800}
                    step={5}
                    autoFocus
                    value={clipModal.value}
                    onChange={(e) => setClipModal({ ...clipModal, value: e.target.value })}
                  />
                </label>
              )}
              {clipModal.kind === 'attributes' && clipModal.meta && (
                <div className="cut-desk-attr-table">
                  <div><span>Track</span><span className="cut-desk-mono">{clipModal.storageTrack}</span></div>
                  <div><span>Start</span><span className="cut-desk-mono">{fmtResolveTimecode(clipModal.meta.start)}</span></div>
                  <div><span>Duration</span><span className="cut-desk-mono">{fmtClipDurationTc(clipModal.meta.duration)}</span></div>
                  <div><span>Speed</span><span className="cut-desk-mono">{Math.round(clipModal.meta.speed * 100)}%</span></div>
                  <div><span>Resolution</span><span className="cut-desk-mono">{clipModal.meta.resolution}</span></div>
                  <div><span>Frame Rate</span><span className="cut-desk-mono">{clipModal.meta.fps} fps</span></div>
                  <div><span>Codec</span><span className="cut-desk-mono">{clipModal.meta.codec}</span></div>
                </div>
              )}
            </div>
            <div className="cut-desk-modal-foot">
              <button
                type="button"
                className="cut-desk-secondary-btn"
                onClick={() => setClipModal(null)}
              >
                {clipModal.kind === 'attributes' ? 'Close' : 'Cancel'}
              </button>
              {clipModal.kind !== 'attributes' && (
                <button
                  type="button"
                  className="cut-desk-primary-btn"
                  onClick={() => {
                    const num = Number(clipModal.value);
                    if (Number.isFinite(num) && num > 0) {
                      if (clipModal.kind === 'duration') {
                        const dur = Math.max(0.2, Number(num.toFixed(2)));
                        if (clipModal.clipKind === 'video') {
                          onPatchV1(clipModal.clipId, { duration: dur }, true);
                        } else {
                          onPatchAudio?.(
                            clipModal.storageTrack === 'A2' ? 'A2' : 'A1',
                            clipModal.clipId,
                            { duration: dur },
                            true,
                          );
                        }
                      } else if (clipModal.kind === 'speed') {
                        const speed = Math.max(0.25, Math.min(8, Number((num / 100).toFixed(2))));
                        if (clipModal.clipKind === 'video') {
                          onPatchV1(
                            clipModal.clipId,
                            { speed, speedRampPreset: 'constant', speedRampPoints: undefined },
                            true,
                          );
                        } else {
                          onPatchAudio?.(
                            clipModal.storageTrack === 'A2' ? 'A2' : 'A1',
                            clipModal.clipId,
                            { speed },
                            true,
                          );
                        }
                      }
                    }
                    setClipModal(null);
                  }}
                >
                  Apply
                </button>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
