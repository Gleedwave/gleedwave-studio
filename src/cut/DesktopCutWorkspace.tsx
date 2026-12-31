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
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ChevronsUpDown,
  Copy,
  Download,
  Eye,
  EyeOff,
  Film,
  FolderOpen,
  Gauge,
  Home,
  Layers,
  Link2,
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
  Type,
  Undo2,
  Unlink2,
  Unlock,
  Upload,
  Volume2,
  Wand2,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import { GleedwaveEmblem } from '../components/GleedwaveBrand';
import { renderVideoScope } from './colorUtils';
import { CutMixerPanel } from './CutMixerPanel';
import { RESOLVE_LUT_CATALOG, type ResolveLutPreset } from './libraryCatalog';
import { STOCK_4K_CLIPS, type Stock4kClip } from './stock4kCatalog';
import {
  DEFAULT_COLOR_GRADE,
  DEFAULT_COLOR_WHEEL,
  DEFAULT_TRACK_ORDER,
  OVERLAY_ELEMENT_PRESETS,
  TRACK_HEIGHT_PRESETS,
  VIDEO_BLEND_MODES,
  clipKey,
  fmtTimecode,
  type AudioChannelState,
  type AudioClip,
  type ClipColorGrade,
  type ColorWheelValue,
  type DeliverSettings,
  type ExtraTrack,
  type ExtraTrackKind,
  type LaneId,
  type MediaAsset,
  type OverlayClip,
  type ScopeMode,
  type TextClip,
  type TimelineMarker,
  type TimelineTool,
  type TrackHeightPreset,
  type TrackId,
  type VideoBlendMode,
  type VideoClip,
  type VideoMaskShape,
  type ViewerZoomMode,
} from './types';
import type { ClipDragMode } from './MagneticTimeline';
import type { WebCodecsCapabilities } from './webCodecsPipeline';
import './cutDesktop.css';

type DesktopModeTab = 'media' | 'color' | 'timeline';
type DesktopInspectorTab = 'color' | 'enhance' | 'masks' | 'export';
type DesktopScopeView = 'all' | 'parade' | 'waveform' | 'vectorscope';

interface InputLutOption {
  id: string;
  label: string;
  gradePatch: Partial<ClipColorGrade>;
}

const INPUT_LUT_OPTIONS: InputLutOption[] = [
  {
    id: 'none',
    label: 'None (Rec.709 Native)',
    gradePatch: {},
  },
  {
    id: 'slog3-rec709',
    label: 'Sony S-Log3 → Rec.709 Cine',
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
    gradePatch: {
      contrast: 124,
      saturation: 114,
      exposure: 0.05,
      lift: { r: -0.04, g: 0, b: 0.05, y: -0.05 },
      gain: { r: 0.06, g: 0.02, b: -0.04, y: 0.04 },
    },
  },
  ...RESOLVE_LUT_CATALOG.slice(0, 6).map((lut) => ({
    id: lut.id,
    label: lut.name,
    gradePatch: lut.grade,
  })),
];

const WORKING_GAMUT_OPTIONS = [
  { id: 'rec709-f16', label: 'Rec.709 (16-bit float)' },
  { id: 'p3-f16', label: 'Display P3 (16-bit float)' },
  { id: 'wide-f16', label: 'Wide Gamut Intermediate (16-bit float)' },
];

const SPEED_PRESETS = [
  { id: 'speed-0.5', name: '0.5× Smooth Slow-Mo', speed: 0.5, tag: 'Speed' },
  { id: 'speed-0.75', name: '0.75× Cinematic Drift', speed: 0.75, tag: 'Speed' },
  { id: 'speed-1.0', name: '1.0× Real-Time Normal', speed: 1.0, tag: 'Speed' },
  { id: 'speed-1.5', name: '1.5× Energetic Pace', speed: 1.5, tag: 'Speed' },
  { id: 'speed-2.0', name: '2.0× Hyper / Time-Lapse', speed: 2.0, tag: 'Speed' },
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

const ENHANCE_ROADMAP_CARDS = [
  {
    id: 'ai-upscale',
    title: 'AI Video Upscale',
    subtitle: '2× / 4× Neural Super-Resolution & Detail Recovery',
    details:
      'Optional Pro / Desktop module for heavy multi-frame super-resolution without taxing browser memory or requiring cloud GPU.',
  },
  {
    id: 'frame-interp',
    title: 'Frame Interpolation',
    subtitle: '24fps → 60fps Optical-Flow Motion Smoothing',
    details:
      'Optional Pro / Desktop optical-flow retiming engine for fluid slow motion and high-frame-rate deliverables.',
  },
  {
    id: 'temporal-denoise',
    title: 'Temporal Denoise',
    subtitle: 'Multi-Frame Low-Light Grain & Noise Reduction',
    details:
      'Optional Pro / Desktop temporal denoiser analyzing adjacent frames to preserve fine texture in low-light footage.',
  },
  {
    id: 'stabilization',
    title: 'Stabilization & Deblur',
    subtitle: 'Perspective, Horizon Lock & Motion Deblur',
    details:
      'Optional Pro / Desktop camera tracking and rolling-shutter correction for handheld shots.',
  },
];

interface DesktopColorWheelProps {
  id: string;
  label: string;
  value: ColorWheelValue;
  onChange: (next: ColorWheelValue) => void;
}

function DesktopColorWheel({ id, label, value, onChange }: DesktopColorWheelProps) {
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
          onClick={() => onChange({ ...DEFAULT_COLOR_WHEEL })}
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
        onDoubleClick={() => onChange({ ...DEFAULT_COLOR_WHEEL })}
        onPointerDown={(e) => {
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
  onTriggerImport: () => void;
  onOpenStockPhotos: () => void;
  onSplitAtTime: (time: number) => void;
  onDeleteSelected: () => void;
  onDuplicateSelected?: () => void;
  onToggleLinkSelected?: () => void;
  onAddMarker?: () => void;
  onAddQuickText: () => void;
  onAddOverlayPreset: (preset: (typeof OVERLAY_ELEMENT_PRESETS)[number]) => void;
  onOpenAudioMixer: () => void;

  onStartClipEditHistory: () => void;
  onUpdateClipTiming: (
    track: TrackId,
    clipId: string,
    patch: Partial<Pick<VideoClip, 'start' | 'duration' | 'sourceStart'>>,
    dragMode?: ClipDragMode,
  ) => void;
  onFinishClipDrag: (track: TrackId, moved: boolean) => void;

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
  trackOrder,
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
  onTriggerImport,
  onOpenStockPhotos,
  onSplitAtTime,
  onDeleteSelected,
  onDuplicateSelected,
  onToggleLinkSelected,
  onAddMarker,
  onAddQuickText,
  onAddOverlayPreset,
  onOpenAudioMixer,
  onStartClipEditHistory,
  onUpdateClipTiming,
  onFinishClipDrag,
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
  const [inspectorTab, setInspectorTab] = useState<DesktopInspectorTab>('color');
  const [scopeView, setScopeView] = useState<DesktopScopeView>('all');
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [addTrackMenuOpen, setAddTrackMenuOpen] = useState(false);
  const [trackSettingsId, setTrackSettingsId] = useState<LaneId | null>(null);
  const [localMasterGainDb, setLocalMasterGainDb] = useState(0);
  const [localMasterMuted, setLocalMasterMuted] = useState(false);
  const [presetQuery, setPresetQuery] = useState('');
  const [inputLutId, setInputLutId] = useState<string>('slog3-rec709');
  const [workingGamut, setWorkingGamut] = useState<string>('rec709-f16');
  const [colorMgmtEnabled, setColorMgmtEnabled] = useState<boolean>(true);
  const [skinToneIsolate, setSkinToneIsolate] = useState<number>(35);
  const [expandedEnhanceId, setExpandedEnhanceId] = useState<string | null>('ai-upscale');
  const [webGpuReady, setWebGpuReady] = useState<boolean>(false);
  const [hevcSupported, setHevcSupported] = useState<boolean>(false);
  const [exportCodecChoice, setExportCodecChoice] = useState<'h265-10bit' | 'h264-mp4' | 'vp9-webm'>('h264-mp4');

  const cubeInputRef = useRef<HTMLInputElement | null>(null);
  const paradeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const waveformCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const vectorCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const singleScopeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const timelineScrollRef = useRef<HTMLDivElement | null>(null);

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

  const orderedTracks: LaneId[] = useMemo(() => {
    const baseTracks: LaneId[] = ['V2', 'V1', 'A1', 'A2'];
    const source = trackOrder && trackOrder.length > 0 ? trackOrder : DEFAULT_TRACK_ORDER;
    const valid = (id: LaneId) => baseTracks.includes(id) || extraById.has(id);
    const out: LaneId[] = [];
    for (const id of source) {
      if (valid(id) && !out.includes(id)) out.push(id);
    }
    for (const id of baseTracks) {
      if (!out.includes(id)) out.push(id);
    }
    for (const id of extraById.keys()) {
      if (!out.includes(id)) out.unshift(id);
    }
    return out;
  }, [trackOrder, extraById]);

  const defaultRowHeight = useCallback(
    (id: LaneId): number => {
      if (id === 'V1') return 48;
      if (id === 'V2') return 34;
      if (id === 'A1' || id === 'A2') return 34;
      const ex = extraById.get(id);
      if (ex?.kind === 'video') return 40;
      if (ex?.kind === 'text' || ex?.kind === 'overlay') return 30;
      return 34;
    },
    [extraById],
  );

  const getRowHeight = useCallback(
    (id: LaneId): number => {
      const explicit = trackHeights[id];
      if (typeof explicit === 'number' && Number.isFinite(explicit)) {
        return Math.max(26, Math.min(96, Math.round(explicit)));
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
      onSetTrackRowHeight(id, cur > base + 10 ? base : Math.min(84, base + 26));
    },
    [defaultRowHeight, getRowHeight, onSetTrackRowHeight],
  );

  const handleMoveTrack = useCallback(
    (id: LaneId, dir: -1 | 1) => {
      if (!onReorderTracks) return;
      const idx = orderedTracks.indexOf(id);
      const target = idx + dir;
      if (idx === -1 || target < 0 || target >= orderedTracks.length) return;
      const next = [...orderedTracks];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      onReorderTracks(next);
    },
    [orderedTracks, onReorderTracks],
  );

  const hasAnyAudio =
    a1Clips.length > 0 ||
    a2Clips.length > 0 ||
    v1Clips.some((c) => c.kind === 'video' && !c.audioDetached);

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
    } else if (tab === 'color') {
      setRightCollapsed(false);
      setInspectorTab('color');
    }
  };

  // Active color grade (falls back to default when no clip is on V1)
  const activeGrade: ClipColorGrade = useMemo(
    () => (colorMgmtEnabled && gradingTargetV1?.color ? gradingTargetV1.color : DEFAULT_COLOR_GRADE),
    [colorMgmtEnabled, gradingTargetV1],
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

  // Ensure a target clip exists when applying color changes (auto-loads first R2 starter clip if empty)
  const ensureColorTarget = useCallback((): VideoClip | null => {
    if (gradingTargetV1) return gradingTargetV1;
    if (v1Clips.length > 0) return v1Clips[0];
    return null;
  }, [gradingTargetV1, v1Clips]);

  const handleInputLutChange = (lutId: string) => {
    setInputLutId(lutId);
    const target = ensureColorTarget();
    if (!target) return;
    const found = INPUT_LUT_OPTIONS.find((o) => o.id === lutId);
    if (!found) return;
    if (lutId === 'none') {
      onResetGrade(target.id);
      return;
    }
    onPatchV1Color(target.id, {
      ...DEFAULT_COLOR_GRADE,
      ...found.gradePatch,
      lift: { ...DEFAULT_COLOR_GRADE.lift, ...(found.gradePatch.lift ?? {}) },
      gamma: { ...DEFAULT_COLOR_GRADE.gamma, ...(found.gradePatch.gamma ?? {}) },
      gain: { ...DEFAULT_COLOR_GRADE.gain, ...(found.gradePatch.gain ?? {}) },
    });
  };

  const handleSkinToneChange = (val: number) => {
    setSkinToneIsolate(val);
    const target = ensureColorTarget();
    if (!target) return;
    // Map skin tone isolation (0..100) to subtle warm midtone + vibrance preservation
    const tempShift = Math.round(((val - 35) / 65) * 14);
    const vibranceShift = Math.round(((val - 35) / 65) * 16);
    onPatchV1Color(target.id, { temperature: tempShift, vibrance: vibranceShift }, false);
  };

  // Filtered Color & Speed presets for Left Sidebar
  const filteredPresets = useMemo(() => {
    const q = presetQuery.trim().toLowerCase();
    const colorItems = RESOLVE_LUT_CATALOG.slice(0, 8).map((lut) => ({
      kind: 'color' as const,
      id: lut.id,
      name: lut.name,
      tag: lut.category,
      lut,
    }));
    const speedItems = SPEED_PRESETS.map((sp) => ({
      kind: 'speed' as const,
      id: sp.id,
      name: sp.name,
      tag: sp.tag,
      speed: sp.speed,
    }));
    const all = [...colorItems, ...speedItems];
    if (!q) return all;
    return all.filter(
      (item) =>
        item.name.toLowerCase().includes(q) || item.tag.toLowerCase().includes(q),
    );
  }, [presetQuery]);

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
    const lutName = INPUT_LUT_OPTIONS.find((l) => l.id === inputLutId)?.label ?? 'Rec.709';
    return `${w}×${h} · ${fps} fps · ${codec} · ${lutName} · 16-bit float`;
  }, [activeV1Asset, deliver.width, deliver.height, deliver.fps, webCodecsCaps, inputLutId]);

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

  // Scrub playhead from ruler click/drag
  const scrubFromClientX = useCallback(
    (clientX: number) => {
      const scroller = timelineScrollRef.current;
      if (!scroller) return;
      const rect = scroller.getBoundingClientRect();
      const x = clientX - rect.left + scroller.scrollLeft;
      const nextTime = Math.max(0, Math.min(timelineDuration, x / pxPerSec));
      onSetPlayhead(Number(nextTime.toFixed(2)));
    },
    [onSetPlayhead, pxPerSec, timelineDuration],
  );

  // V1 clip trim handle dragging
  const startV1Trim = (
    e: ReactPointerEvent<HTMLDivElement>,
    clip: VideoClip,
    side: 'left' | 'right',
  ) => {
    e.stopPropagation();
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
        const clamped = Math.max(-origStart, Math.min(origDuration - 0.5, dt));
        onUpdateClipTiming(
          'V1',
          clip.id,
          {
            start: Number((origStart + clamped).toFixed(2)),
            duration: Number((origDuration - clamped).toFixed(2)),
            sourceStart: Number(Math.max(0, origSourceStart + clamped).toFixed(2)),
          },
          'trim-left',
        );
      } else {
        const nextDur = Math.max(0.5, origDuration + dt);
        onUpdateClipTiming(
          'V1',
          clip.id,
          { duration: Number(nextDur.toFixed(2)) },
          'trim-right',
        );
      }
    };

    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      onFinishClipDrag('V1', moved);
    };

    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // V2 overlay/text items unified for the V2 track row
  const v2Items = useMemo(() => {
    const items: { id: string; key: string; label: string; start: number; duration: number }[] = [];
    v2Clips.forEach((c) =>
      items.push({ id: c.id, key: clipKey('V2', c.id), label: c.name, start: c.start, duration: c.duration }),
    );
    o1Clips.forEach((c) =>
      items.push({ id: c.id, key: clipKey('O1', c.id), label: c.label, start: c.start, duration: c.duration }),
    );
    t1Clips.forEach((c) =>
      items.push({ id: c.id, key: clipKey('T1', c.id), label: c.text, start: c.start, duration: c.duration }),
    );
    return items;
  }, [v2Clips, o1Clips, t1Clips]);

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
                ['color', 'ENHANCE & COLOR'],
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

      {/* ── MAIN 4-ZONE BODY ─────────────────────────────────────────────── */}
      <div className="cut-desk-body">
        {/* ZONE 1: Far-Left Slim Tool Rail */}
        <aside className="cut-desk-rail" aria-label="Editing Tool Rail">
          <div className="cut-desk-rail-group">
            <button
              id="cut-desk-tool-select"
              type="button"
              className={`cut-desk-rail-btn ${timelineTool === 'select' ? 'active' : ''}`}
              title="Select Tool (V)"
              aria-label="Select Tool"
              onClick={() => onSelectTool('select')}
            >
              <MousePointer2 size={15} />
            </button>
            <button
              id="cut-desk-tool-razor"
              type="button"
              className={`cut-desk-rail-btn ${timelineTool === 'blade' ? 'active' : ''}`}
              title="Trim / Razor Tool (B)"
              aria-label="Trim or Razor Tool"
              onClick={() => onSelectTool('blade')}
            >
              <Scissors size={15} />
            </button>
            <button
              id="cut-desk-tool-mask"
              type="button"
              className={`cut-desk-rail-btn ${inspectorTab === 'masks' && !rightCollapsed ? 'active' : ''}`}
              title="Mask / Overlay"
              aria-label="Mask and Overlay"
              onClick={() => {
                setRightCollapsed(false);
                setInspectorTab('masks');
              }}
            >
              <Layers size={15} />
            </button>
            <button
              id="cut-desk-tool-text"
              type="button"
              className="cut-desk-rail-btn"
              title="Add Text Overlay"
              aria-label="Add Text Overlay"
              onClick={onAddQuickText}
            >
              <Type size={15} />
            </button>
            <button
              id="cut-desk-tool-audio"
              type="button"
              className="cut-desk-rail-btn"
              title="Audio Mixer & EQ"
              aria-label="Audio Mixer"
              onClick={onOpenAudioMixer}
            >
              <Volume2 size={15} />
            </button>
            <button
              id="cut-desk-tool-zoom"
              type="button"
              className="cut-desk-rail-btn"
              title="Cycle Viewer Zoom"
              aria-label="Zoom Viewer"
              onClick={() => {
                const order: ViewerZoomMode[] = ['fit', '50', '100', '200'];
                const next = order[(order.indexOf(viewerZoom) + 1) % order.length];
                onChangeViewerZoom(next);
              }}
            >
              <Search size={15} />
            </button>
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
              <Settings size={15} />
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

        {/* ZONE 2: Left Sidebar (~260px, Collapsible) */}
        {leftCollapsed ? (
          <button
            id="cut-desk-expand-left"
            type="button"
            className="cut-desk-sidebar-collapsed-tab"
            title="Expand Media Pool & Presets"
            aria-label="Expand Left Sidebar"
            onClick={() => setLeftCollapsed(false)}
          >
            <ChevronRight size={14} />
          </button>
        ) : (
          <aside className="cut-desk-left-sidebar" aria-label="Media Pool and Presets">
            {/* Upper: Media Pool */}
            <div className="cut-desk-media-pool">
              <div className="cut-desk-section-head">
                <span className="cut-desk-section-title">
                  <Film size={12} /> Media Pool
                </span>
                <div className="cut-desk-section-actions">
                  <button
                    id="cut-desk-import-btn"
                    type="button"
                    className="cut-desk-mini-btn"
                    title="Import local media"
                    onClick={onTriggerImport}
                  >
                    <Upload size={11} /> Import
                  </button>
                  <button
                    type="button"
                    className="cut-desk-mini-btn"
                    title="Stock Photos"
                    onClick={onOpenStockPhotos}
                  >
                    <Plus size={11} />
                  </button>
                  <button
                    id="cut-desk-collapse-left"
                    type="button"
                    className="cut-desk-mini-btn"
                    title="Collapse Sidebar"
                    aria-label="Collapse Left Sidebar"
                    onClick={() => setLeftCollapsed(true)}
                  >
                    <ChevronLeft size={12} />
                  </button>
                </div>
              </div>

              <div className="cut-desk-media-list">
                {/* User / Imported Media Bin */}
                {mediaBin.map((asset) => {
                  const isActive = activeV1Asset?.id === asset.id;
                  const thumb = asset.thumbnails?.[0] || (asset.kind === 'image' ? asset.url : '');
                  return (
                    <button
                      key={asset.id}
                      type="button"
                      className={`cut-desk-clip-card ${isActive ? 'active' : ''}`}
                      onClick={() => {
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
                          onAddAssetToTimeline(asset, asset.kind === 'audio' ? 'A1' : 'V1');
                        }
                      }}
                    >
                      <div className="cut-desk-clip-thumb">
                        {thumb && <img src={thumb} alt={asset.name} />}
                        <span className="cut-desk-clip-dur cut-desk-mono">
                          {fmtTimecode(asset.duration).slice(3, 8)}
                        </span>
                      </div>
                      <div className="cut-desk-clip-meta">
                        <div className="cut-desk-clip-name-row">
                          <span className="cut-desk-clip-name">{asset.name}</span>
                          {isActive && <span className="cut-desk-active-pill">Active</span>}
                        </div>
                        <span className="cut-desk-clip-spec cut-desk-mono">
                          {asset.width || 1920}×{asset.height || 1080} · {asset.fps || 30} fps
                        </span>
                        <span className="cut-desk-clip-spec">
                          {asset.codec || 'Local Media'}
                        </span>
                      </div>
                    </button>
                  );
                })}

                {/* R2 Starter 4K Clips (always accessible directly from Media Pool) */}
                {STOCK_4K_CLIPS.slice(0, 6).map((clip) => {
                  const isLoading = loadingStockId === clip.id;
                  const matchedBin = mediaBin.find((m) => m.name.includes(clip.title));
                  const isActive = Boolean(matchedBin && activeV1Asset?.id === matchedBin.id);
                  return (
                    <button
                      key={clip.id}
                      id={`cut-desk-r2-clip-${clip.id}`}
                      type="button"
                      className={`cut-desk-clip-card ${isActive ? 'active' : ''}`}
                      onClick={() => onAddStockClip(clip)}
                    >
                      <div className="cut-desk-clip-thumb">
                        <img
                          src={clip.posterUrl}
                          alt={clip.title}
                          crossOrigin="anonymous"
                          loading="lazy"
                        />
                        <span className="cut-desk-clip-dur cut-desk-mono">
                          {fmtTimecode(clip.duration).slice(3, 8)}
                        </span>
                      </div>
                      <div className="cut-desk-clip-meta">
                        <div className="cut-desk-clip-name-row">
                          <span className="cut-desk-clip-name">{clip.title}</span>
                          {isActive && <span className="cut-desk-active-pill">Active</span>}
                        </div>
                        <span className="cut-desk-clip-spec cut-desk-mono">
                          {clip.width}×{clip.height} · 30 fps
                        </span>
                        <span className="cut-desk-clip-spec">
                          {isLoading ? 'Loading from R2…' : `R2 4K · ${clip.category}`}
                        </span>
                      </div>
                    </button>
                  );
                })}
              </div>

              <div className="cut-desk-pool-foot cut-desk-mono">
                <span>{mediaBin.length + Math.min(6, STOCK_4K_CLIPS.length)} Clips</span>
                <span>16-bit float · Rec.709</span>
              </div>
            </div>

            {/* Lower: Color & Speed Presets */}
            <div className="cut-desk-presets-section">
              <div className="cut-desk-section-head">
                <span className="cut-desk-section-title">
                  <Sparkles size={12} /> Color &amp; Speed Presets
                </span>
              </div>

              <div className="cut-desk-preset-search-wrap">
                <Search size={12} className="cut-desk-preset-search-icon" />
                <input
                  id="cut-desk-preset-search"
                  type="text"
                  className="cut-desk-preset-search"
                  placeholder="Search LUTs & speed curves…"
                  value={presetQuery}
                  onChange={(e) => setPresetQuery(e.target.value)}
                />
              </div>

              <div className="cut-desk-preset-list">
                {filteredPresets.map((item) => {
                  const isActive =
                    item.kind === 'color'
                      ? gradingTargetV1?.colorPresetId === item.id
                      : Boolean(gradingTargetV1 && Math.abs(gradingTargetV1.speed - item.speed) < 0.01);
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`cut-desk-preset-row ${isActive ? 'active' : ''}`}
                      onClick={() => {
                        if (item.kind === 'color') {
                          onApplyLutPreset(item.lut);
                        } else {
                          const target = ensureColorTarget();
                          if (target) {
                            onPatchV1(target.id, { speed: item.speed }, true);
                          }
                        }
                      }}
                    >
                      <span>{item.name}</span>
                      <span className="cut-desk-preset-tag">{item.tag}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </aside>
        )}

        {/* CENTER COLUMN: Viewer + Bottom Multi-Track Timeline */}
        <main className="cut-desk-center-col">
          {/* ZONE 3: Center Viewer */}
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

            {/* Bottom Metadata Strip */}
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

          {/* ZONE 5: Bottom Multi-Track Timeline */}
          <section
            className={`cut-desk-timeline ${modeTab === 'timeline' ? 'expanded' : ''}`}
            aria-label="Multi-Track Timeline"
          >
            {/* 3-Zone Pro NLE Timeline Toolbar: Left (+/Settings) | Center (Edit Tools) | Right (Zoom/Fit) */}
            <div style={{ position: 'relative', flexShrink: 0, zIndex: 25 }}>
              <div className="cut-desk-tl-toolbar" data-testid="timeline-toolbar">
                {/* LEFT ZONE: + Add Track & Settings Gear */}
                <div className="cut-desk-tl-toolbar-group">
                  <button
                    type="button"
                    className={`cut-desk-tl-icon-btn ${addTrackMenuOpen ? 'active' : ''}`}
                    data-testid="toolbar-add-track-menu"
                    aria-expanded={addTrackMenuOpen}
                    title="Add Track (Video / Audio / Subtitle)"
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

                {/* CENTER ZONE: Select, Blade/Split, Trim, Edit/Ripple, Duplicate, Delete, Link/Unlink, Magnet/Snap, Marker */}
                <div className="cut-desk-tl-center-tools" data-testid="timeline-center-tools">
                  <button
                    type="button"
                    className={`cut-desk-tl-icon-btn ${timelineTool === 'select' ? 'active' : ''}`}
                    data-tool="select"
                    aria-pressed={timelineTool === 'select'}
                    title="Select / Pointer Tool (V)"
                    aria-label="Select Tool"
                    onClick={() => onSelectTool('select')}
                  >
                    <MousePointer2 size={13} />
                  </button>
                  <button
                    type="button"
                    className={`cut-desk-tl-icon-btn ${timelineTool === 'blade' ? 'active' : ''}`}
                    data-tool="blade"
                    aria-pressed={timelineTool === 'blade'}
                    title="Blade / Split Tool (B · Click again to split at playhead)"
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
                    className={`cut-desk-tl-icon-btn ${timelineTool === 'roll' ? 'active' : ''}`}
                    data-tool="trim"
                    aria-pressed={timelineTool === 'roll'}
                    title="Trim Tool (T)"
                    aria-label="Trim Tool"
                    onClick={() => onSelectTool('roll')}
                  >
                    <SlidersHorizontal size={13} />
                  </button>
                  <button
                    type="button"
                    className={`cut-desk-tl-icon-btn ${timelineTool === 'ripple' || magneticRipple ? 'active' : ''}`}
                    data-tool="ripple"
                    aria-pressed={timelineTool === 'ripple' || magneticRipple}
                    title="Edit / Ripple Mode (R)"
                    aria-label="Edit Ripple Tool"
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
                    className="cut-desk-tl-icon-btn"
                    data-testid="toolbar-duplicate-btn"
                    disabled={selectedKeys.length === 0 || !onDuplicateSelected}
                    title="Duplicate Selected Clip (Ctrl+D)"
                    aria-label="Duplicate Selected"
                    onClick={() => onDuplicateSelected?.()}
                  >
                    <Copy size={13} />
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
                    <Trash2 size={13} />
                  </button>

                  <span className="cut-desk-tl-sep" />

                  <button
                    type="button"
                    className={`cut-desk-tl-icon-btn ${linkToggleState === 'unlink' ? 'active' : ''}`}
                    data-testid="toolbar-link-toggle"
                    aria-pressed={linkToggleState === 'unlink'}
                    disabled={linkToggleState === 'disabled' || !onToggleLinkSelected}
                    title={
                      linkToggleState === 'unlink'
                        ? 'Unlink Video & Audio (Ctrl+L)'
                        : 'Link Video & Audio (Ctrl+L)'
                    }
                    aria-label="Link or Unlink Clips"
                    onClick={() => onToggleLinkSelected?.()}
                  >
                    {linkToggleState === 'unlink' ? <Link2 size={13} /> : <Unlink2 size={13} />}
                  </button>
                  <button
                    type="button"
                    className={`cut-desk-tl-icon-btn ${snapEnabled ? 'active' : ''}`}
                    data-testid="toolbar-snap-toggle"
                    aria-pressed={snapEnabled}
                    title={snapEnabled ? 'Magnetic Snap ON (N)' : 'Magnetic Snap OFF (N)'}
                    aria-label="Toggle Snapping"
                    onClick={onToggleSnap}
                  >
                    <Magnet size={13} />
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
                    <Bookmark size={13} />
                  </button>
                </div>

                {/* RIGHT ZONE: Zoom (- / slider / +) & Fit */}
                <div className="cut-desk-tl-toolbar-group">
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
                    style={{ width: 68 }}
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
                  <button
                    type="button"
                    className="cut-desk-mini-btn"
                    data-testid="toolbar-zoom-fit"
                    title="Fit Timeline to Window (Shift+Z)"
                    onClick={() => {
                      const w = timelineScrollRef.current?.clientWidth || 720;
                      if (onFitZoom) onFitZoom(w);
                      else onSetZoom(48);
                    }}
                  >
                    Fit
                  </button>
                </div>
              </div>

              {/* + Add Track Dropdown (Video / Audio / Subtitle) */}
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
                    <span>Add Video Track</span>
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
                    <span>Add Audio Track</span>
                  </button>
                  <button
                    type="button"
                    className="cut-desk-tl-popover-item"
                    data-testid="add-track-subtitle"
                    onClick={() => {
                      onAddTrack?.('text');
                      setAddTrackMenuOpen(false);
                    }}
                  >
                    <Subtitles size={12} style={{ color: '#c4b5fd' }} />
                    <span>Add Subtitle Track</span>
                  </button>
                </div>
              )}

              {/* Settings Gear Popover (Track Height / Lock / Remove) */}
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
                                ] ?? (preset === 'S' ? 28 : preset === 'L' ? 64 : 40);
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

            <div className="cut-desk-tl-main">
              {/* Left Track Headers (Ordered + Compact Expand/Collapse + Up/Down Reorder Arrows) */}
              <div className="cut-desk-tl-headers">
                <div className="cut-desk-tl-ruler-head cut-desk-mono">Timecode</div>

                <div className="cut-desk-tl-headers-scroll">
                  {orderedTracks.map((trackId, idx) => {
                    const rowH = getRowHeight(trackId);
                    const ex = extraById.get(trackId);
                    const badgeClass =
                      trackId === 'V1'
                        ? 'v1'
                        : trackId === 'V2' || ex?.kind === 'video'
                          ? 'v2'
                          : trackId === 'A1' || ex?.kind === 'audio'
                            ? 'a1'
                            : trackId === 'A2' || ex?.kind === 'sfx'
                              ? 'a2'
                              : 'v2';
                    const subLabel =
                      trackId === 'V1'
                        ? 'Main Video'
                        : trackId === 'V2'
                          ? 'Overlay / Sub'
                          : trackId === 'A1'
                            ? 'Audio Stereo'
                            : trackId === 'A2'
                              ? 'Dialogue / SFX'
                              : ex?.kind === 'video'
                                ? 'Video Track'
                                : ex?.kind === 'audio' || ex?.kind === 'sfx'
                                  ? 'Audio Track'
                                  : 'Subtitle Track';
                    const isLocked = Boolean(lockedTracks[trackId]);

                    return (
                      <div
                        key={trackId}
                        data-testid={`track-header-${trackId}`}
                        className={`cut-desk-tl-track-head ${badgeClass}`}
                        style={{ height: rowH }}
                      >
                        <div className="cut-desk-tl-track-label">
                          <span className={`cut-desk-tl-track-badge ${badgeClass}`}>
                            {trackId}
                            {isLocked && <Lock size={9} />}
                          </span>
                          <span className="cut-desk-tl-track-sub">{subLabel}</span>
                        </div>

                        <div className="cut-desk-tl-ms-group">
                          <button
                            type="button"
                            className="cut-desk-ms-btn"
                            title={`Expand / collapse ${trackId} height`}
                            aria-label={`Toggle height for ${trackId}`}
                            onClick={() => toggleExpandRow(trackId)}
                          >
                            <ChevronsUpDown size={10} />
                          </button>
                          <button
                            type="button"
                            className="cut-desk-ms-btn"
                            disabled={idx === 0}
                            title={`Move ${trackId} up`}
                            aria-label={`Move ${trackId} up`}
                            onClick={() => handleMoveTrack(trackId, -1)}
                          >
                            <ChevronUp size={10} />
                          </button>
                          <button
                            type="button"
                            className="cut-desk-ms-btn"
                            disabled={idx === orderedTracks.length - 1}
                            title={`Move ${trackId} down`}
                            aria-label={`Move ${trackId} down`}
                            onClick={() => handleMoveTrack(trackId, 1)}
                          >
                            <ChevronDown size={10} />
                          </button>
                          {trackId === 'V2' && (
                            <button
                              type="button"
                              className="cut-desk-ms-btn"
                              title={v2Visible ? 'Hide V2' : 'Show V2'}
                              aria-label="Toggle V2 visibility"
                              onClick={onToggleV2Visible}
                            >
                              {v2Visible ? <Eye size={10} /> : <EyeOff size={10} />}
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
                                className={`cut-desk-ms-btn ${channels.A1.muted ? 'muted' : ''}`}
                                title="Mute A1"
                                onClick={() =>
                                  onUpdateChannel('A1', { muted: !channels.A1.muted })
                                }
                              >
                                M
                              </button>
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
                            </>
                          )}
                          {trackId === 'A2' && (
                            <>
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
                              {hiddenTracks[trackId] ? <EyeOff size={10} /> : <Eye size={10} />}
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Scrollable Timeline Tracks */}
              <div ref={timelineScrollRef} className="cut-desk-tl-scroll">
                <div className="cut-desk-tl-canvas" style={{ width: timelineCanvasWidth }}>
                  {/* Time Ruler + Markers */}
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
                        {fmtTimecode(t).slice(0, 8)}
                      </div>
                    ))}
                    {markers.map((mk) => (
                      <div
                        key={mk.id}
                        title={`${mk.label} (${fmtTimecode(mk.time).slice(0, 8)})`}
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
                          background: mk.color || '#f59e0b',
                          clipPath: 'polygon(0 0, 100% 0, 100% 65%, 50% 100%, 0 65%)',
                          cursor: 'pointer',
                          zIndex: 6,
                        }}
                      />
                    ))}
                  </div>

                  {/* Ordered Lanes */}
                  {orderedTracks.map((trackId) => {
                    const rowH = getRowHeight(trackId);

                    if (trackId === 'V2') {
                      return (
                        <div key={trackId} className="cut-desk-tl-lane v2" style={{ height: rowH }}>
                          {v2Items.map((item) => (
                            <div
                              key={item.id}
                              className={`cut-desk-tl-clip v2 ${selectedKeys.includes(item.key) ? 'selected' : ''}`}
                              style={{
                                left: item.start * pxPerSec,
                                width: Math.max(36, item.duration * pxPerSec),
                                opacity: v2Visible ? 1 : 0.35,
                              }}
                              onClick={() => onSelectKeys([item.key])}
                            >
                              <div className="cut-desk-tl-clip-head">
                                <span>{item.label}</span>
                              </div>
                            </div>
                          ))}
                        </div>
                      );
                    }

                    if (trackId === 'V1') {
                      return (
                        <div key={trackId} className="cut-desk-tl-lane v1" style={{ height: rowH }}>
                          {v1Clips.map((clip) => {
                            const asset = mediaBinById.get(clip.mediaId);
                            const thumbs = asset?.thumbnails ?? [];
                            const widthPx = Math.max(48, clip.duration * pxPerSec);
                            const key = clipKey('V1', clip.id);
                            const isSel = selectedKeys.includes(key);
                            const repeatCount = Math.max(1, Math.min(12, Math.ceil(widthPx / 44)));
                            return (
                              <div
                                key={clip.id}
                                className={`cut-desk-tl-clip v1 ${isSel ? 'selected' : ''}`}
                                style={{ left: clip.start * pxPerSec, width: widthPx }}
                                onClick={(e) => {
                                  if (timelineTool === 'blade') {
                                    const rect = e.currentTarget.getBoundingClientRect();
                                    const rel = (e.clientX - rect.left) / pxPerSec;
                                    onSplitAtTime(Number((clip.start + rel).toFixed(2)));
                                  } else {
                                    onSelectKeys([key]);
                                  }
                                }}
                              >
                                <div
                                  className="cut-desk-tl-trim left"
                                  title="Drag to trim In point"
                                  onPointerDown={(e) => startV1Trim(e, clip, 'left')}
                                />
                                <div className="cut-desk-tl-clip-head">
                                  <span>{clip.name}</span>
                                  <span className="cut-desk-mono">{clip.speed}×</span>
                                </div>
                                <div className="cut-desk-tl-filmstrip">
                                  {Array.from({ length: repeatCount }).map((_, idx) => {
                                    const src = thumbs.length > 0 ? thumbs[idx % thumbs.length] : '';
                                    return src ? (
                                      <img key={idx} src={src} alt="" draggable={false} />
                                    ) : null;
                                  })}
                                </div>
                                <div
                                  className="cut-desk-tl-trim right"
                                  title="Drag to trim Out point"
                                  onPointerDown={(e) => startV1Trim(e, clip, 'right')}
                                />
                              </div>
                            );
                          })}
                        </div>
                      );
                    }

                    if (trackId === 'A1') {
                      return (
                        <div key={trackId} className="cut-desk-tl-lane a1" style={{ height: rowH }}>
                          {a1Clips.map((clip) => {
                            const asset = mediaBinById.get(clip.mediaId);
                            const wave = asset?.waveform?.length
                              ? asset.waveform
                              : [0.3, 0.7, 0.5, 0.9, 0.4, 0.6, 0.8, 0.35];
                            const widthPx = Math.max(44, clip.duration * pxPerSec);
                            const bars = Math.max(10, Math.min(80, Math.floor(widthPx / 3)));
                            const key = clipKey('A1', clip.id);
                            return (
                              <div
                                key={clip.id}
                                className={`cut-desk-tl-clip a1 ${selectedKeys.includes(key) ? 'selected' : ''}`}
                                style={{ left: clip.start * pxPerSec, width: widthPx }}
                                onClick={() => onSelectKeys([key])}
                              >
                                <div className="cut-desk-tl-wave">
                                  {Array.from({ length: bars }).map((_, idx) => {
                                    const amp = wave[idx % wave.length] ?? 0.5;
                                    return (
                                      <span
                                        key={idx}
                                        className="cut-desk-tl-wave-bar"
                                        style={{ height: `${Math.max(18, Math.round(amp * 92))}%` }}
                                      />
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      );
                    }

                    if (trackId === 'A2') {
                      return (
                        <div key={trackId} className="cut-desk-tl-lane a2" style={{ height: rowH }}>
                          {a2Clips.map((clip) => {
                            const asset = mediaBinById.get(clip.mediaId);
                            const wave = asset?.waveform?.length
                              ? asset.waveform
                              : [0.25, 0.6, 0.85, 0.4, 0.75, 0.3];
                            const widthPx = Math.max(44, clip.duration * pxPerSec);
                            const bars = Math.max(10, Math.min(80, Math.floor(widthPx / 3)));
                            const key = clipKey('A2', clip.id);
                            return (
                              <div
                                key={clip.id}
                                className={`cut-desk-tl-clip a2 ${selectedKeys.includes(key) ? 'selected' : ''}`}
                                style={{ left: clip.start * pxPerSec, width: widthPx }}
                                onClick={() => onSelectKeys([key])}
                              >
                                <div className="cut-desk-tl-wave">
                                  {Array.from({ length: bars }).map((_, idx) => {
                                    const amp = wave[idx % wave.length] ?? 0.5;
                                    return (
                                      <span
                                        key={idx}
                                        className="cut-desk-tl-wave-bar"
                                        style={{ height: `${Math.max(18, Math.round(amp * 92))}%` }}
                                      />
                                    );
                                  })}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      );
                    }

                    // User-added extra track lane (V3, A3, T2, etc.)
                    const ex = extraById.get(trackId);
                    const laneCls =
                      ex?.kind === 'audio' || ex?.kind === 'sfx' ? 'a1' : 'v2';
                    return (
                      <div
                        key={trackId}
                        data-testid={`track-lane-${trackId}`}
                        className={`cut-desk-tl-lane ${laneCls}`}
                        style={{
                          height: rowH,
                          opacity: hiddenTracks[trackId] ? 0.35 : 1,
                        }}
                      />
                    );
                  })}

                  {/* Vertical White Playhead */}
                  <div
                    className="cut-desk-playhead"
                    style={{ left: playhead * pxPerSec }}
                    aria-hidden="true"
                  >
                    <div className="cut-desk-playhead-cap" />
                  </div>
                </div>
              </div>

              {/* Right Edge: Compact 48kHz Vertical Audio Mixer (A1 / A2 / A3 / Mst) */}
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
            </div>
          </section>
        </main>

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
          <aside className="cut-desk-inspector" aria-label="Color Scopes and Inspector">
            {/* Top: Live Multi-Scope Switcher */}
            <div className="cut-desk-scopes-box">
              <div className="cut-desk-scopes-head">
                <span className="cut-desk-section-title">Video Scopes</span>
                <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
                  <div className="cut-desk-scope-pills" role="group" aria-label="Scope Mode">
                    {(
                      [
                        ['parade', 'Parade'],
                        ['waveform', 'Waveform'],
                        ['vectorscope', 'Vector'],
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
                  <button
                    id="cut-desk-collapse-right"
                    type="button"
                    className="cut-desk-mini-btn"
                    title="Collapse Inspector"
                    aria-label="Collapse Right Inspector"
                    onClick={() => setRightCollapsed(true)}
                  >
                    <ChevronRight size={12} />
                  </button>
                </div>
              </div>

              {scopeView === 'all' ? (
                <div className="cut-desk-scopes-grid all">
                  <div className="cut-desk-scope-canvas-wrap">
                    <canvas
                      ref={paradeCanvasRef}
                      width={120}
                      height={92}
                      className="cut-desk-scope-canvas"
                    />
                    <span className="cut-desk-scope-tag">RGB</span>
                  </div>
                  <div className="cut-desk-scope-canvas-wrap">
                    <canvas
                      ref={waveformCanvasRef}
                      width={120}
                      height={92}
                      className="cut-desk-scope-canvas"
                    />
                    <span className="cut-desk-scope-tag">LUMA</span>
                  </div>
                  <div className="cut-desk-scope-canvas-wrap">
                    <canvas
                      ref={vectorCanvasRef}
                      width={120}
                      height={92}
                      className="cut-desk-scope-canvas"
                    />
                    <span className="cut-desk-scope-tag">VEC</span>
                  </div>
                </div>
              ) : (
                <div className="cut-desk-scopes-grid single">
                  <div className="cut-desk-scope-canvas-wrap">
                    <canvas
                      ref={singleScopeCanvasRef}
                      width={284}
                      height={92}
                      className="cut-desk-scope-canvas"
                    />
                  </div>
                </div>
              )}

              <div className="cut-desk-scopes-caption cut-desk-mono">
                Input: {INPUT_LUT_OPTIONS.find((l) => l.id === inputLutId)?.label ?? 'Rec.709'} ·{' '}
                {WORKING_GAMUT_OPTIONS.find((g) => g.id === workingGamut)?.label ?? '16-bit float'}
              </div>
            </div>

            {/* 4 Inspector Tabs */}
            <div className="cut-desk-insp-tabs" role="tablist" aria-label="Inspector Tabs">
              {(
                [
                  ['color', 'COLOR / LUT'],
                  ['enhance', 'ENHANCE'],
                  ['masks', 'MASKS'],
                  ['export', 'EXPORT'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  id={`cut-desk-insp-tab-${id}`}
                  type="button"
                  role="tab"
                  aria-selected={inspectorTab === id}
                  className={`cut-desk-insp-tab ${inspectorTab === id ? 'active' : ''}`}
                  onClick={() => setInspectorTab(id)}
                >
                  {label}
                </button>
              ))}
            </div>

            {/* Tab Body */}
            <div className="cut-desk-insp-scroll">
              {/* TAB 1: COLOR / LUT (Default Active) */}
              {inspectorTab === 'color' && (
                <>
                  <div className="cut-desk-card">
                    <div className="cut-desk-card-head">
                      <span className="cut-desk-card-title">
                        <Sliders size={12} /> Color Management &amp; LUTs
                      </span>
                      <button
                        type="button"
                        className={`cut-desk-switch ${colorMgmtEnabled ? 'on' : ''}`}
                        aria-label="Toggle Color Management"
                        onClick={() => setColorMgmtEnabled((v) => !v)}
                      />
                    </div>

                    <div className="cut-desk-field-row">
                      <label htmlFor="cut-desk-input-lut" className="cut-desk-field-label">
                        Input LUT
                      </label>
                      <select
                        id="cut-desk-input-lut"
                        className="cut-desk-field-select"
                        value={inputLutId}
                        onChange={(e) => handleInputLutChange(e.target.value)}
                      >
                        {INPUT_LUT_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="cut-desk-field-row">
                      <label htmlFor="cut-desk-gamut" className="cut-desk-field-label">
                        Working Gamut
                      </label>
                      <select
                        id="cut-desk-gamut"
                        className="cut-desk-field-select"
                        value={workingGamut}
                        onChange={(e) => setWorkingGamut(e.target.value)}
                      >
                        {WORKING_GAMUT_OPTIONS.map((opt) => (
                          <option key={opt.id} value={opt.id}>
                            {opt.label}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="cut-desk-slider-row">
                      <div className="cut-desk-slider-top">
                        <span>Skin Tone Isolate</span>
                        <span className="cut-desk-mono">{skinToneIsolate}%</span>
                      </div>
                      <input
                        id="cut-desk-skin-tone-slider"
                        type="range"
                        min={0}
                        max={100}
                        value={skinToneIsolate}
                        className="cut-desk-range"
                        onChange={(e) => handleSkinToneChange(Number(e.target.value))}
                      />
                    </div>

                    <button
                      type="button"
                      className="cut-desk-secondary-btn"
                      onClick={() => cubeInputRef.current?.click()}
                    >
                      <Upload size={11} /> Import Custom .cube LUT
                    </button>
                  </div>

                  {/* 3-Way Color Wheels (Lift / Gamma / Gain) */}
                  <div className="cut-desk-card">
                    <div className="cut-desk-card-head">
                      <span className="cut-desk-card-title">3-Way Color Wheels</span>
                      <button
                        id="cut-desk-reset-wheels-btn"
                        type="button"
                        className="cut-desk-mini-btn"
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
                        onChange={(next) => {
                          const target = ensureColorTarget();
                          if (target) onPatchV1Color(target.id, { lift: next }, false);
                        }}
                      />
                      <DesktopColorWheel
                        id="cut-desk-wheel-gamma"
                        label="Gamma"
                        value={activeGrade.gamma}
                        onChange={(next) => {
                          const target = ensureColorTarget();
                          if (target) onPatchV1Color(target.id, { gamma: next }, false);
                        }}
                      />
                      <DesktopColorWheel
                        id="cut-desk-wheel-gain"
                        label="Gain"
                        value={activeGrade.gain}
                        onChange={(next) => {
                          const target = ensureColorTarget();
                          if (target) onPatchV1Color(target.id, { gain: next }, false);
                        }}
                      />
                    </div>

                    {/* Primary Balance Sliders */}
                    <div className="cut-desk-slider-row">
                      <div className="cut-desk-slider-top">
                        <span>Exposure</span>
                        <span className="cut-desk-mono">{activeGrade.exposure.toFixed(2)} EV</span>
                      </div>
                      <input
                        type="range"
                        min={-2}
                        max={2}
                        step={0.05}
                        value={activeGrade.exposure}
                        className="cut-desk-range"
                        onChange={(e) => {
                          const target = ensureColorTarget();
                          if (target)
                            onPatchV1Color(target.id, { exposure: Number(e.target.value) }, false);
                        }}
                      />
                    </div>

                    <div className="cut-desk-slider-row">
                      <div className="cut-desk-slider-top">
                        <span>Contrast</span>
                        <span className="cut-desk-mono">{activeGrade.contrast}%</span>
                      </div>
                      <input
                        type="range"
                        min={50}
                        max={160}
                        step={1}
                        value={activeGrade.contrast}
                        className="cut-desk-range"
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
                        type="range"
                        min={0}
                        max={200}
                        step={1}
                        value={activeGrade.saturation}
                        className="cut-desk-range"
                        onChange={(e) => {
                          const target = ensureColorTarget();
                          if (target)
                            onPatchV1Color(target.id, { saturation: Number(e.target.value) }, false);
                        }}
                      />
                    </div>
                  </div>
                </>
              )}

              {/* TAB 2: ENHANCE (Roadmap Cards — Coming Soon · Optional Pro / Desktop) */}
              {inspectorTab === 'enhance' && (
                <>
                  <div className="cut-desk-card" style={{ borderColor: 'rgba(59, 130, 246, 0.3)' }}>
                    <div className="cut-desk-card-head">
                      <span className="cut-desk-card-title">
                        <Wand2 size={12} /> Client-Side Roadmap
                      </span>
                    </div>
                    <p style={{ margin: 0, fontSize: 11, color: 'var(--desk-text-2)' }}>
                      Gleedwave Cut runs 100% in your browser via WebGPU, WASM, and WebCodecs with
                      zero server GPU. Heavy neural video models below are planned as an optional
                      Pro / Desktop add-on.
                    </p>
                  </div>

                  {ENHANCE_ROADMAP_CARDS.map((card) => {
                    const expanded = expandedEnhanceId === card.id;
                    return (
                      <div key={card.id} className="cut-desk-roadmap-card">
                        <div
                          className="cut-desk-roadmap-head"
                          role="button"
                          tabIndex={0}
                          onClick={() =>
                            setExpandedEnhanceId((cur) => (cur === card.id ? null : card.id))
                          }
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              setExpandedEnhanceId((cur) => (cur === card.id ? null : card.id));
                            }
                          }}
                        >
                          <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                            <span style={{ fontWeight: 700, fontSize: 11.5 }}>{card.title}</span>
                            <span style={{ fontSize: 10, color: 'var(--desk-text-3)' }}>
                              {card.subtitle}
                            </span>
                          </div>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span className="cut-desk-roadmap-badge">
                              Coming Soon · Optional Pro / Desktop
                            </span>
                            <button
                              type="button"
                              className="cut-desk-switch"
                              disabled
                              aria-label={`${card.title} coming soon`}
                              onClick={(e) => e.stopPropagation()}
                            />
                          </div>
                        </div>
                        {expanded && (
                          <div className="cut-desk-roadmap-body">{card.details}</div>
                        )}
                      </div>
                    );
                  })}
                </>
              )}

              {/* TAB 3: MASKS (Client-Side Mask & Overlay Controls) */}
              {inspectorTab === 'masks' && (
                <>
                  <div className="cut-desk-card">
                    <div className="cut-desk-card-head">
                      <span className="cut-desk-card-title">
                        <Layers size={12} /> Clip Mask &amp; Compositing
                      </span>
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
                            onPatchV1(target.id, { maskShape: e.target.value as VideoMaskShape });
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

                    <div className="cut-desk-slider-row">
                      <div className="cut-desk-slider-top">
                        <span>Clip Opacity</span>
                        <span className="cut-desk-mono">
                          {Math.round((gradingTargetV1?.opacity ?? 1) * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={100}
                        value={Math.round((gradingTargetV1?.opacity ?? 1) * 100)}
                        className="cut-desk-range"
                        onChange={(e) => {
                          const target = ensureColorTarget();
                          if (target)
                            onPatchV1(target.id, { opacity: Number(e.target.value) / 100 }, false);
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
                        value={gradingTargetV1?.blendMode ?? 'normal'}
                        onChange={(e) => {
                          const target = ensureColorTarget();
                          if (target)
                            onPatchV1(target.id, { blendMode: e.target.value as VideoBlendMode });
                        }}
                      >
                        {VIDEO_BLEND_MODES.map((bm) => (
                          <option key={bm.id} value={bm.id}>
                            {bm.label}
                          </option>
                        ))}
                      </select>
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

              {/* TAB 4: EXPORT (WebCodecs MP4 / WebM + Future Desktop ProRes Note) */}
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
                        <option value="prores-desktop" disabled>
                          ProRes 422 HQ / 12-bit (Future Desktop Export)
                        </option>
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

                    <p style={{ margin: 0, fontSize: 10, color: 'var(--desk-text-3)' }}>
                      12-bit RAW &amp; Apple ProRes 422 HQ mastering will be available in the
                      upcoming Gleedwave Desktop app.
                    </p>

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
        )}
      </div>
    </div>
  );
}
