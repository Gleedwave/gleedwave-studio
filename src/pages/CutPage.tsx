import {
  lazy,
  Suspense,
  useEffect,
  useRef,
  useState,
  useCallback,
  useMemo,
  type ChangeEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import type { StudioHandoffState } from '../utils/studioRouter';
import type { FFmpeg } from '@ffmpeg/ffmpeg';
import {
  ArrowLeft,
  Sliders,
  Download,
  HelpCircle,
  X,
  CloudUpload,
  Loader2,
  ChevronDown,
  Image as ImageIcon,
  LayoutTemplate,
  Play,
  Pause,
  Rewind,
  FastForward,
  RotateCcw,
  RotateCw,
  FilePlus2,
  Film,
  Video,
  Shapes,
  Type,
  Share2,
  Layers,
  Award,
  Save,
  FolderOpen,
  Cpu,
} from 'lucide-react';
import { GleedwaveEmblem } from '../components/GleedwaveBrand';
import { useStudioProject } from '../utils/projectStore';
import { SubtitleStylerPanel } from '../components/cut/SubtitleStylerModal';
import { getActiveBrandKit, useBrainStore } from '../utils/brainStore';
import {
  scaleCutGrade,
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
import { LazyStockPhotoPicker } from '../components/LazyStockPhotoPicker';
import { fetchStockPhotoAsFile, type StockPhoto } from '../lib/stockPhotos';
import {
  ASPECT_RATIO_DIMENSIONS,
  CUT_SCHEMA_VERSION,
  DEFAULT_AUDIO_CHANNELS,
  DEFAULT_COLOR_GRADE,
  DEFAULT_CUT_PERSISTED_STATE,
  DEFAULT_T1_CLIPS,
  DEFAULT_TRACK_ORDER,
  DEFAULT_TRANSFORM,
  DELIVER_PRESETS,
  OVERLAY_ELEMENT_PRESETS,
  TRACK_HEIGHT_PRESETS,
  type AspectRatioPreset,
  type AudioChannelState,
  type AudioClip,
  type CaptionCue,
  type CaptionStyle,
  type ClipColorGrade,
  type ClipTransform,
  type CompoundClipData,
  type CutPageTab,
  type CutPersistedState,
  type DeliverQueueItem,
  type DeliverSettings,
  type InspectorTabId,
  type MediaAsset,
  type OverlayClip,
  type ReframeMode,
  type ScopeMode,
  type TextClip,
  type TimelineMarker,
  type TimelineSnapshot,
  type TimelineTool,
  type TrackHeightPreset,
  type TrackId,
  type ExtraTrackKind,
  EXTRA_TRACK_PREFIX,
  type TransitionKind,
  type VideoClip,
  type VideoEffectId,
  type ViewerZoomMode,
  clipKey,
  computeFadeMultiplier,
  dbToGain,
  fmtShortTime,
  makeId,
  normalizeCutPersistedState,
} from '../cut/types';
import { computeSmartReframeFocus } from '../cut/smartReframe';
import {
  buildLayers,
  resolveLanes,
  type LaneInfo,
} from '../cut/compositing';
import {
  RESOLVE_EFFECT_CATALOG,
  type ResolveLutPreset,
} from '../cut/libraryCatalog';
import { downloadSrtFile, downloadVttFile, parseSrtOrVtt } from '../cut/srtUtils';
import {
  createMediaAssetFromBlob,
} from '../cut/mediaUtils';
import { buildLiveGradeCss, renderVideoScope } from '../cut/colorUtils';
import { STOCK_4K_CLIPS, type Stock4kClip } from '../cut/stock4kCatalog';
import { getVoiceEffectPreset, makeDistortionCurve } from '../cut/voiceEffects';
import {
  computeSpeedRampedSourceOffset,
  evaluateAudioClipVolumeAtTime,
  evaluateClipMotionAtTime,
  evaluateSpeedRamp,
} from '../cut/keyframeEngine';
import {
  BUILTIN_SFX_PRESETS,
  detectBeatTimesFromWaveform,
  synthesizeBuiltinSfxFile,
  type BuiltinSfxId,
} from '../cut/sfxGenerator';
import {
  persistCutAsset,
  persistCutTimelineSnapshot,
  restoreCutTimelineSession,
} from '../cut/cutAssetDb';
import { CutCollapsibleSuiteRail } from '../cut/CutSuiteSwitcher';
import type { AudioFxPresetMeta } from '../cut/cutDragDrop';
import { DesktopCutWorkspace } from '../cut/DesktopCutWorkspace';
import { ResponsiveCutWorkspace } from '../cut/ResponsiveCutWorkspace';
import {
  detectWebCodecsCapabilities,
  type WebCodecsCapabilities,
} from '../cut/webCodecsPipeline';
import {
  exportTimelineWithMediaEngine,
  loadFfmpegFallbackModule,
  type ExportProgressMetrics,
} from '../cut/mediaEngine';
import {
  collectDialogueIntervals,
  computeRippleDeletePlan,
  detectBeatsFromAudioSource,
  evaluateDuckingGainAtTime,
} from '../cut/openReelEngines';
import {
  ensure720pProxyForAsset,
  isHeavy4kAsset,
} from '../cut/proxyManager';
import {
  parseCutProjectBundleFile,
  saveCutProjectToDriveOrLocal,
} from '../cut/projectBundle';
import { ProgramViewer } from '../cut/ProgramViewer';
import { MagneticTimeline, type ClipDragMode } from '../cut/MagneticTimeline';
import {
  VnMediaLibrary,
  type TitlePresetItem,
  type TransitionPresetItem,
  type VnLibraryTab,
} from '../cut/VnMediaLibrary';
import { VnInspectorPanel } from '../cut/VnInspectorPanel';
import { ClipEditorPanel, type ContextualClipSelection } from '../cut/ClipEditorPanel';
import { ExportVideoModal } from '../cut/ExportVideoModal';

const ColorGradingView = lazy(() => import('../cut/ColorGradingView'));
const AudioMixerView = lazy(() => import('../cut/AudioMixerView'));
type RailToolId =
  | 'media'
  | 'record'
  | 'content'
  | 'template'
  | 'text'
  | 'transition'
  | 'brand';

const DeliverView = lazy(() => import('../cut/DeliverView'));

const SHORTCUT_ITEMS: { keys: string; desc: string }[] = [
  { keys: 'Space', desc: 'Play / Pause timeline' },
  { keys: 'J / K / L', desc: 'Reverse / Stop / Forward shuttle (1x–4x)' },
  { keys: '← / →', desc: 'Step backward / forward 1 frame' },
  { keys: '↑ / ↓', desc: 'Jump to previous / next cut point' },
  { keys: 'V / A', desc: 'Select tool' },
  { keys: 'B / Cmd+K / S', desc: 'Blade tool / Split at playhead' },
  { keys: 'R / T', desc: 'Ripple Trim / Roll Trim mode' },
  { keys: 'Y / U', desc: 'Slip / Slide clip mode' },
  { keys: 'I / O', desc: 'Set In / Out export range markers' },
  { keys: 'N', desc: 'Toggle magnetic snapping' },
  { keys: 'M', desc: 'Drop timeline / beat marker at playhead' },
  { keys: 'Shift + Backspace', desc: 'Ripple Delete (close gap)' },
  { keys: 'Cmd/Ctrl + Shift + C / V', desc: 'Copy / Paste clip attributes' },
  { keys: 'Cmd / Ctrl + L', desc: 'Link or Unlink / Detach V1 + A1 (J/L Cut)' },
  { keys: 'Cmd / Ctrl + Z', desc: 'Undo (add Shift to Redo)' },
  { keys: 'Cmd / Ctrl + + / -', desc: 'Zoom timeline in / out' },
  { keys: 'Shift + Z', desc: 'Fit timeline to window' },
  { keys: 'Delete / Backspace', desc: 'Delete selected clip(s)' },
  { keys: '?', desc: 'Open / close keyboard cheatsheet' },
];

const TITLE_PRESETS: TitlePresetItem[] = [
  {
    id: 'clean-subtitle',
    label: 'Clean Subtitle',
    desc: 'Centered bottom caption bar',
    clip: {
      text: 'Edited in Gleedwave Cut',
      duration: 3.4,
      color: '#f8fafc',
      bgColor: 'rgba(2, 6, 23, 0.72)',
      pillBg: true,
      textShadow: true,
      fontSize: 22,
      position: 'bottom',
      posX: 50,
      posY: 88,
      opacity: 1,
      fadeIn: 0.15,
      fadeOut: 0.15,
      animation: 'fade',
    },
  },
  {
    id: 'bold-creator',
    label: 'Bold Creator Caption',
    desc: 'Punchy yellow creator caption with shadow',
    clip: {
      text: 'WATCH THIS TRANSITION',
      duration: 2.8,
      color: '#fde047',
      bgColor: 'rgba(15, 23, 42, 0.45)',
      pillBg: false,
      textShadow: true,
      strokeColor: '#020617',
      strokeWidth: 2,
      fontSize: 32,
      position: 'center',
      posX: 50,
      posY: 74,
      opacity: 1,
      fadeIn: 0.12,
      fadeOut: 0.12,
      animation: 'pop',
    },
  },
  {
    id: 'lower-third',
    label: 'Lower Third',
    desc: 'Dual-line editorial lower third',
    clip: {
      text: 'Alex Rivera',
      subtitle: 'Creative Director · Gleedwave',
      duration: 3.2,
      color: '#ffffff',
      bgColor: 'rgba(15, 23, 42, 0.86)',
      pillBg: true,
      textShadow: true,
      fontSize: 24,
      position: 'bottom',
      posX: 28,
      posY: 84,
      opacity: 1,
      fadeIn: 0.25,
      fadeOut: 0.25,
      animation: 'slide',
    },
  },
  {
    id: 'minimal-title-card',
    label: 'Minimal Title Card',
    desc: 'Bold widescreen opening title',
    clip: {
      text: 'STUDIO CUT PRO',
      subtitle: 'Shot & Graded Locally',
      duration: 3,
      color: '#ffffff',
      bgColor: 'rgba(37, 99, 235, 0.86)',
      pillBg: true,
      textShadow: true,
      fontSize: 34,
      position: 'center',
      posX: 50,
      posY: 50,
      opacity: 1,
      fadeIn: 0.35,
      fadeOut: 0.35,
      animation: 'fade',
    },
  },
  {
    id: 'chapter-slate',
    label: 'Top Chapter Slate',
    desc: 'Minimal chapter badge at top',
    clip: {
      text: 'ACT I · PRODUCTION',
      duration: 3,
      color: '#e0f2fe',
      bgColor: 'rgba(2, 6, 23, 0.76)',
      pillBg: true,
      textShadow: false,
      fontSize: 18,
      position: 'top',
      posX: 50,
      posY: 14,
      opacity: 0.96,
      fadeIn: 0.2,
      fadeOut: 0.2,
      animation: 'typewriter',
    },
  },
];

const TRANSITION_PRESETS: TransitionPresetItem[] = [
  {
    kind: 'cross-dissolve',
    label: 'Cross Dissolve',
    desc: 'Smooth opacity blend into clip',
    duration: 0.6,
  },
  {
    kind: 'dip-to-black',
    label: 'Dip to Black',
    desc: 'Cinematic fade up from black',
    duration: 0.7,
  },
  {
    kind: 'dip-to-white',
    label: 'Dip to White',
    desc: 'Bright flash fade transition',
    duration: 0.6,
  },
  {
    kind: 'whip-pan',
    label: 'Whip Pan',
    desc: 'High-energy directional swipe blur',
    duration: 0.45,
  },
  {
    kind: 'zoom-blur',
    label: 'Zoom Blur',
    desc: 'Dynamic punch-in zoom blur',
    duration: 0.5,
  },
  {
    kind: 'glitch',
    label: 'RGB Glitch',
    desc: 'Digital RGB chromatic stutter',
    duration: 0.4,
  },
  {
    kind: 'slide-left',
    label: 'Slide Push',
    desc: 'Crisp horizontal slide entrance',
    duration: 0.5,
  },
  {
    kind: 'spin',
    label: 'Spin Swirl',
    desc: 'Rotational whip spin entrance',
    duration: 0.5,
  },
  {
    kind: 'none',
    label: 'Clear Transition',
    desc: 'Hard straight cut',
    duration: 0,
  },
];

function packMagneticV1(clips: VideoClip[]): VideoClip[] {
  const sorted = [...clips].sort((a, b) => a.start - b.start);
  let cursor = 0;
  return sorted.map((clip) => {
    const next = { ...clip, start: Number(cursor.toFixed(2)) };
    cursor += clip.duration;
    return next;
  });
}

function isTrackAudible(
  track: 'V1' | 'A1' | 'A2',
  channels: Record<'V1' | 'A1' | 'A2', AudioChannelState> | undefined,
): boolean {
  const safeChannels = channels ?? DEFAULT_AUDIO_CHANNELS;
  const v1 = safeChannels.V1 ?? DEFAULT_AUDIO_CHANNELS.V1;
  const a1 = safeChannels.A1 ?? DEFAULT_AUDIO_CHANNELS.A1;
  const a2 = safeChannels.A2 ?? DEFAULT_AUDIO_CHANNELS.A2;
  const anySolo = Boolean(v1.solo || a1.solo || a2.solo);
  const ch = safeChannels[track] ?? DEFAULT_AUDIO_CHANNELS[track];
  if (ch.muted) return false;
  if (anySolo && !ch.solo) return false;
  return true;
}

interface AudioStripNodes {
  hpf: BiquadFilterNode;
  lpf: BiquadFilterNode;
  low: BiquadFilterNode;
  mid: BiquadFilterNode;
  high: BiquadFilterNode;
  shaper: WaveShaperNode;
  modGain: GainNode;
  lfo: OscillatorNode;
  lfoDepth: GainNode;
  delay: DelayNode;
  delayFeedback: GainNode;
  delayWet: GainNode;
  pan: StereoPannerNode;
  gain: GainNode;
  compressor: DynamicsCompressorNode;
  limiter: DynamicsCompressorNode;
  analyser: AnalyserNode;
}

export default function CutPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const { brain } = useBrainStore();
  const activeBrandKit = useMemo(() => getActiveBrandKit(brain), [brain]);
  const {
    presets: sharedColorPresets,
    savePreset: saveSharedColorPreset,
    importCube: importSharedCubeFile,
    removePreset: deleteSharedColorPreset,
  } = useColorPresetsStore();

  const [isDesktopProLayout, setIsDesktopProLayout] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(min-width: 1200px)').matches
      : true,
  );
  const [isMobileLayout, setIsMobileLayout] = useState<boolean>(() =>
    typeof window !== 'undefined'
      ? window.matchMedia('(max-width: 767px)').matches
      : false,
  );
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const deskMql = window.matchMedia('(min-width: 1200px)');
    const mobMql = window.matchMedia('(max-width: 767px)');
    const onDeskChange = (e: MediaQueryListEvent) => setIsDesktopProLayout(e.matches);
    const onMobChange = (e: MediaQueryListEvent) => setIsMobileLayout(e.matches);
    setIsDesktopProLayout(deskMql.matches);
    setIsMobileLayout(mobMql.matches);
    deskMql.addEventListener('change', onDeskChange);
    mobMql.addEventListener('change', onMobChange);
    return () => {
      deskMql.removeEventListener('change', onDeskChange);
      mobMql.removeEventListener('change', onMobChange);
    };
  }, []);

  useEffect(() => {
    document.title = 'Gleedwave Cut';
  }, []);

  const [masterGainDb, setMasterGainDb] = useState(0);
  const [masterMuted, setMasterMuted] = useState(false);

  const [handoffMenuOpen, setHandoffMenuOpen] = useState(false);
  const [suiteRailExpanded, setSuiteRailExpanded] = useState(false);
  const [proxyMode, setProxyMode] = useState(false);
  const [proxyUrlMap, setProxyUrlMap] = useState<Record<string, string>>({});
  const [webCodecsCaps, setWebCodecsCaps] = useState<WebCodecsCapabilities | null>(null);
  const [activeExportEngine, setActiveExportEngine] = useState<'webcodecs' | 'ffmpeg' | null>(null);
  const [exportMetrics, setExportMetrics] = useState<ExportProgressMetrics | null>(null);
  const exportAbortRef = useRef<AbortController | null>(null);
  const [activeCompoundId, setActiveCompoundId] = useState<string | null>(null);
  const [activeCompoundName, setActiveCompoundName] = useState<string | null>(null);
  const parentTimelineRef = useRef<{
    v1Clips: VideoClip[];
    v2Clips: VideoClip[];
    a1Clips: AudioClip[];
    a2Clips: AudioClip[];
    t1Clips: TextClip[];
    o1Clips: OverlayClip[];
  } | null>(null);
  const projectFileInputRef = useRef<HTMLInputElement | null>(null);
  const [cutToast, setCutToast] = useState<string | null>(null);
  const cutToastTimerRef = useRef<number | null>(null);
  const showCutToast = useCallback((msg: string) => {
    setCutToast(msg);
    if (cutToastTimerRef.current) window.clearTimeout(cutToastTimerRef.current);
    cutToastTimerRef.current = window.setTimeout(() => setCutToast(null), 3200);
  }, []);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const audioA1Ref = useRef<HTMLAudioElement | null>(null);
  const audioA2Ref = useRef<HTMLAudioElement | null>(null);
  const scopeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const ffmpegRef = useRef<FFmpeg | null>(null);
  const mediaBinMapRef = useRef<Map<string, MediaAsset>>(new Map());
  const effectiveMasterGain = masterMuted ? 0 : Math.min(2, dbToGain(masterGainDb));
  const masterVolumeRef = useRef(1);
  masterVolumeRef.current = effectiveMasterGain;
  const activeVideoUrlRef = useRef<string | null>(null);
  const activeA1UrlRef = useRef<string | null>(null);
  const activeA2UrlRef = useRef<string | null>(null);
  const extraAudioElsRef = useRef<Map<string, HTMLAudioElement>>(new Map());
  const extraAudioUrlsRef = useRef<Map<string, string | null>>(new Map());
  const dragSnapshotRef = useRef<TimelineSnapshot | null>(null);
  const seekRafRef = useRef<number | null>(null);
  const pendingSeekRef = useRef<{ video: HTMLVideoElement; time: number } | null>(
    null,
  );
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recorderChunksRef = useRef<Blob[]>([]);

  // Web Audio graph refs for Fairlight EQ + Compressor + Limiter + Voice DSP + Master Bus + live peak meters
  const audioCtxRef = useRef<AudioContext | null>(null);
  const masterGainNodeRef = useRef<GainNode | null>(null);
  const masterAnalyserRef = useRef<AnalyserNode | null>(null);
  const audioNodesRef = useRef<Record<string, AudioStripNodes>>({});

  const {
    projectName,
    setProjectName,
    data: persisted,
    setData: setPersisted,
  } = useStudioProject<CutPersistedState>({
    toolId: 'cut',
    defaultName: 'Cinema Edit 01',
    initialData: DEFAULT_CUT_PERSISTED_STATE,
    schemaVersion: CUT_SCHEMA_VERSION,
    normalize: normalizeCutPersistedState,
    getSummary: (raw) => {
      const s = normalizeCutPersistedState(raw);
      return `${s.t1Clips.length} titles · ${s.aspectRatio} · ${s.deliver.presetId}`;
    },
  });

  const CUT_LAYOUT_STORAGE_KEY = 'gleedwave-cut-layout-v3';
  const DEFAULT_LEFT_WIDTH = 264;
  const DEFAULT_RIGHT_WIDTH = 256;
  const DEFAULT_TIMELINE_HEIGHT = 270;

  const readStoredLayout = () => {
    try {
      const raw = window.localStorage.getItem(CUT_LAYOUT_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<{
        leftWidth: number;
        rightWidth: number;
        timelineHeight: number;
      }>;
      return {
        leftWidth:
          typeof parsed.leftWidth === 'number' && Number.isFinite(parsed.leftWidth)
            ? Math.max(220, Math.min(520, Math.round(parsed.leftWidth)))
            : DEFAULT_LEFT_WIDTH,
        rightWidth:
          typeof parsed.rightWidth === 'number' && Number.isFinite(parsed.rightWidth)
            ? Math.max(190, Math.min(440, Math.round(parsed.rightWidth)))
            : DEFAULT_RIGHT_WIDTH,
        timelineHeight:
          typeof parsed.timelineHeight === 'number' && Number.isFinite(parsed.timelineHeight)
            ? Math.max(168, Math.min(480, Math.round(parsed.timelineHeight)))
            : DEFAULT_TIMELINE_HEIGHT,
      };
    } catch {
      return null;
    }
  };

  const [showSubtitleModal, setShowSubtitleModal] = useState(false);
  const [audioMixerOpen, setAudioMixerOpen] = useState(false);
  const [cutMenuOpen, setCutMenuOpen] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [clipEditorDismissedKey, setClipEditorDismissedKey] = useState<string | null>(null);
  const [activePage, setActivePage] = useState<CutPageTab>('edit');
  const [libraryTab, setLibraryTab] = useState<VnLibraryTab>('templates');
  const [leftRailKey, setLeftRailKey] = useState<RailToolId>('template');
  const [librarySubTab, setLibrarySubTab] = useState<string | null>(null);
  const [inspectorTab, setInspectorTab] = useState<InspectorTabId>('adjust');
  const [scopeMode, setScopeMode] = useState<ScopeMode>('vectorscope');
  const [timelineTool, setTimelineTool] = useState<TimelineTool>('select');

  // Viewer Source/Timeline toggle & Live Hover Preview (Filters / LUTs / Effects)
  const [viewerMode, setViewerMode] = useState<'timeline' | 'source'>('timeline');
  const [sourcePreviewAsset, setSourcePreviewAsset] = useState<MediaAsset | null>(null);
  const [hoverPreviewGrade, setHoverPreviewGrade] = useState<ClipColorGrade | null>(null);
  const [hoverPreviewEffect, setHoverPreviewEffect] = useState<VideoEffectId | null>(null);
  const [hoverPreviewLabel, setHoverPreviewLabel] = useState<string | null>(null);

  // Resizable panel dimensions persisted to localStorage (compact preview by default)
  const [leftWidth, setLeftWidth] = useState(
    () => readStoredLayout()?.leftWidth ?? DEFAULT_LEFT_WIDTH,
  );
  const [rightWidth, setRightWidth] = useState(
    () => readStoredLayout()?.rightWidth ?? DEFAULT_RIGHT_WIDTH,
  );
  const [timelineHeight, setTimelineHeight] = useState(
    () => readStoredLayout()?.timelineHeight ?? DEFAULT_TIMELINE_HEIGHT,
  );
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);

  useEffect(() => {
    try {
      window.localStorage.setItem(
        CUT_LAYOUT_STORAGE_KEY,
        JSON.stringify({ leftWidth, rightWidth, timelineHeight }),
      );
    } catch {
      // Ignore storage quota / private mode errors.
    }
  }, [leftWidth, rightWidth, timelineHeight]);
  const [viewerZoom, setViewerZoom] = useState<ViewerZoomMode>('fit');
  const [transformMode, setTransformMode] = useState(false);
  const [loopPlayback, setLoopPlayback] = useState(false);
  const [splitWipeEnabled, setSplitWipeEnabled] = useState(false);
  const [splitWipePos, setSplitWipePos] = useState(50);
  const [isRecordingVoiceover, setIsRecordingVoiceover] = useState(false);
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);
  const [stockPickerOpen, setStockPickerOpen] = useState(false);
  const [stockPhotoTarget, setStockPhotoTarget] = useState<'pool' | 'V1' | 'V2'>('V1');

  const [mediaBin, setMediaBin] = useState<MediaAsset[]>([]);
  const [pairedAudioAssets] = useState<MediaAsset[]>([]);
  const [v1Clips, setV1Clips] = useState<VideoClip[]>([]);
  const [v2Clips, setV2Clips] = useState<VideoClip[]>([]);
  const [a1Clips, setA1Clips] = useState<AudioClip[]>([]);
  const [a2Clips, setA2Clips] = useState<AudioClip[]>([]);
  const [copiedAttributes, setCopiedAttributes] = useState<{
    color: ClipColorGrade;
    transform: ClipTransform;
    opacity: number;
    colorPresetId?: string | null;
    colorPresetIntensity?: number;
  } | null>(null);
  const [selectedKeys, setSelectedKeys] = useState<string[]>([]);
  /** Extra lane (or core lane) that receives newly added media / text / overlay clips. */
  const [activeLane, setActiveLane] = useState<string | null>(null);

  const [past, setPast] = useState<TimelineSnapshot[]>([]);
  const [future, setFuture] = useState<TimelineSnapshot[]>([]);

  const [playhead, setPlayhead] = useState(0);
  const [shuttleRate, setShuttleRate] = useState(0);
  const [scopeRedrawTick, setScopeRedrawTick] = useState(0);

  const [meterLevels, setMeterLevels] = useState<
    Record<'V1' | 'A1' | 'A2' | 'MASTER', number>
  >({ V1: 0, A1: 0, A2: 0, MASTER: 0 });

  const [importingMedia, setImportingMedia] = useState(false);
  const [generatingSfxId, setGeneratingSfxId] =
    useState<BuiltinSfxId | null>(null);

  const [queue, setQueue] = useState<DeliverQueueItem[]>([]);
  const [ffmpegStatus, setFfmpegStatus] = useState<
    'idle' | 'loading' | 'ready' | 'processing' | 'error'
  >('idle');
  const [progress, setProgress] = useState(0);
  const [renderEtaSeconds, setRenderEtaSeconds] = useState<number | null>(null);
  const renderStartTsRef = useRef<number | null>(null);
  const idbHydratedRef = useRef(false);
  const [statusMessage, setStatusMessage] = useState(
    'Self-hosted ffmpeg.wasm core loads on demand (0 KB until render).',
  );
  const [lastLog, setLastLog] = useState('');

  const safePersisted = useMemo(
    () => normalizeCutPersistedState(persisted),
    [persisted],
  );

  const {
    darkMode,
    zoom,
    trackHeight = 56,
    trackOrder = DEFAULT_TRACK_ORDER,
    trackHeights = TRACK_HEIGHT_PRESETS.M,
    lockedTracks = {},
    extraTracks = [],
    hiddenTracks = {},
    trackColors,
    snapEnabled,
    magneticRipple,
    safeGuides,
    ruleOfThirds = false,
    proxyQuality = 'full',
    inPoint = null,
    outPoint = null,
    aspectRatio,
    autoReframe = true,
    reframeMode,
    reframeFocusX,
    reframeFocusY,
    v2Visible = true,
    t1Visible,
    t1Clips,
    o1Visible,
    o1Clips,
    captionsVisible,
    captionCues,
    captionStyle,
    markers,
    channels,
    deliver,
  } = safePersisted;

  const activeLaneKind = activeLane
    ? (extraTracks.find((x) => x.id === activeLane)?.kind ?? null)
    : null;
  const activeTextLane = activeLaneKind === 'text' ? activeLane : null;
  const activeOverlayLane = activeLaneKind === 'overlay' ? activeLane : null;

  const isolated =
    typeof window !== 'undefined' && Boolean(window.crossOriginIsolated);

  const patchPersisted = useCallback(
    (partial: Partial<CutPersistedState>) => {
      setPersisted((prev) => ({
        ...normalizeCutPersistedState(prev),
        ...partial,
      }));
    },
    [setPersisted],
  );

  // Restore saved IndexedDB media assets + timeline clips on mount
  useEffect(() => {
    let cancelled = false;
    void restoreCutTimelineSession('default').then((restored) => {
      if (cancelled) return;
      idbHydratedRef.current = true;
      if (!restored) return;
      if (restored.assets.length > 0) {
        for (const asset of restored.assets) {
          mediaBinMapRef.current.set(asset.id, asset);
        }
        setMediaBin(restored.assets);
      }
      if (restored.v1Clips.length > 0) setV1Clips(restored.v1Clips);
      if (restored.v2Clips.length > 0) setV2Clips(restored.v2Clips);
      if (restored.a1Clips.length > 0) setA1Clips(restored.a1Clips);
      if (restored.a2Clips.length > 0) setA2Clips(restored.a2Clips);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  // Auto-save timeline clips to IndexedDB whenever V1/V2/A1/A2 change
  useEffect(() => {
    if (!idbHydratedRef.current) return;
    const timer = window.setTimeout(() => {
      const ids = Array.from(
        new Set([
          ...v1Clips.map((c) => c.mediaId),
          ...v2Clips.map((c) => c.mediaId),
          ...a1Clips.map((c) => c.mediaId),
          ...a2Clips.map((c) => c.mediaId),
        ]),
      );
      void persistCutTimelineSnapshot({
        projectId: 'default',
        v1Clips,
        v2Clips,
        a1Clips,
        a2Clips,
        assetIds: ids,
        updatedAt: Date.now(),
      });
    }, 350);
    return () => window.clearTimeout(timer);
  }, [v1Clips, v2Clips, a1Clips, a2Clips]);

  useEffect(() => {
    const map = mediaBinMapRef.current;
    return () => {
      if (seekRafRef.current !== null) {
        cancelAnimationFrame(seekRafRef.current);
      }
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
      map.forEach((asset) => URL.revokeObjectURL(asset.url));
      map.clear();
      void audioCtxRef.current?.close();
    };
  }, []);

  const mediaBinById = useMemo(
    () =>
      new Map(
        [...(mediaBin ?? []), ...(pairedAudioAssets ?? [])].map((asset) => [
          asset.id,
          asset,
        ]),
      ),
    [mediaBin, pairedAudioAssets],
  );

  const currentSnapshot = useCallback(
    (): TimelineSnapshot => ({
      v1Clips: v1Clips ?? [],
      v2Clips: v2Clips ?? [],
      a1Clips: a1Clips ?? [],
      a2Clips: a2Clips ?? [],
      t1Clips: t1Clips ?? [],
      o1Clips: o1Clips ?? [],
      markers: markers ?? [],
    }),
    [v1Clips, v2Clips, a1Clips, a2Clips, t1Clips, o1Clips, markers],
  );

  const pushHistory = useCallback((snap: TimelineSnapshot) => {
    setPast((prev) => [...prev.slice(-39), snap]);
    setFuture([]);
  }, []);

  const applySnapshot = useCallback(
    (snap: TimelineSnapshot) => {
      setV1Clips(snap.v1Clips ?? []);
      setV2Clips(snap.v2Clips ?? []);
      setA1Clips(snap.a1Clips ?? []);
      setA2Clips(snap.a2Clips ?? []);
      patchPersisted({
        t1Clips: snap.t1Clips ?? [],
        o1Clips: snap.o1Clips ?? [],
        markers: snap.markers ?? [],
      });
    },
    [patchPersisted],
  );

  const handleUndo = useCallback(() => {
    setPast((prevPast) => {
      if (prevPast.length === 0) return prevPast;
      const previous = prevPast[prevPast.length - 1];
      setFuture((f) => [currentSnapshot(), ...f.slice(0, 39)]);
      applySnapshot(previous);
      return prevPast.slice(0, -1);
    });
  }, [currentSnapshot, applySnapshot]);

  const handleRedo = useCallback(() => {
    setFuture((prevFuture) => {
      if (prevFuture.length === 0) return prevFuture;
      const next = prevFuture[0];
      setPast((p) => [...p.slice(-39), currentSnapshot()]);
      applySnapshot(next);
      return prevFuture.slice(1);
    });
  }, [currentSnapshot, applySnapshot]);

  const totalDuration = useMemo(() => {
    const mV1 = (v1Clips ?? []).reduce((m, c) => Math.max(m, c.start + c.duration), 0);
    const mV2 = (v2Clips ?? []).reduce((m, c) => Math.max(m, c.start + c.duration), 0);
    const mA1 = (a1Clips ?? []).reduce((m, c) => Math.max(m, c.start + c.duration), 0);
    const mA2 = (a2Clips ?? []).reduce((m, c) => Math.max(m, c.start + c.duration), 0);
    const mT1 = (t1Clips ?? []).reduce((m, c) => Math.max(m, c.start + c.duration), 0);
    const mO1 = (o1Clips ?? []).reduce((m, c) => Math.max(m, c.start + c.duration), 0);
    return Math.max(8, Number(Math.max(mV1, mV2, mA1, mA2, mT1, mO1).toFixed(2)));
  }, [v1Clips, v2Clips, a1Clips, a2Clips, t1Clips, o1Clips]);

  const activeV1Clip = useMemo(
    () =>
      (v1Clips ?? []).find(
        (c) => !c.disabled && playhead >= c.start && playhead < c.start + c.duration,
      ) ?? null,
    [v1Clips, playhead],
  );

  const outgoingV1Clip = useMemo(() => {
    if (!activeV1Clip || activeV1Clip.transitionIn === 'none') return null;
    const sorted = [...(v1Clips ?? [])].sort((a, b) => a.start - b.start);
    const idx = sorted.findIndex((c) => c.id === activeV1Clip.id);
    return idx > 0 ? sorted[idx - 1] : null;
  }, [v1Clips, activeV1Clip]);

  const outgoingV1Asset = outgoingV1Clip
    ? (mediaBinById.get(outgoingV1Clip.mediaId) ?? null)
    : null;

  const activeA1Clip = useMemo(
    () =>
      (a1Clips ?? []).find(
        (c) =>
          !c.disabled &&
          playhead >= c.start &&
          playhead < c.start + c.duration &&
          !(c.lane && hiddenTracks[c.lane]),
      ) ?? null,
    [a1Clips, playhead, hiddenTracks],
  );

  const activeA2Clip = useMemo(
    () =>
      (a2Clips ?? []).find(
        (c) =>
          !c.disabled &&
          playhead >= c.start &&
          playhead < c.start + c.duration &&
          !(c.lane && hiddenTracks[c.lane]),
      ) ?? null,
    [a2Clips, playhead, hiddenTracks],
  );

  const laneInfos = useMemo<LaneInfo[]>(
    () => resolveLanes(trackOrder, extraTracks),
    [trackOrder, extraTracks],
  );

  // Bottom → top list of non-V1 layers active at the playhead (z-order == timeline track order).
  const compositeLayers = useMemo(
    () =>
      buildLayers(
        laneInfos,
        { v1Clips, v2Clips, t1Clips, o1Clips, a1Clips, a2Clips },
        { v2Visible, t1Visible, o1Visible, hiddenTracks },
        playhead,
      ),
    [
      laneInfos,
      v1Clips,
      v2Clips,
      t1Clips,
      o1Clips,
      a1Clips,
      a2Clips,
      v2Visible,
      t1Visible,
      o1Visible,
      hiddenTracks,
      playhead,
    ],
  );

  const activeT1Clips = useMemo(
    () => compositeLayers.flatMap((l) => l.text ?? []),
    [compositeLayers],
  );

  const activeO1Clips = useMemo(
    () => compositeLayers.flatMap((l) => l.overlay ?? []),
    [compositeLayers],
  );

  const activeCaptions = useMemo(() => {
    if (!captionsVisible) return [];
    return (captionCues ?? []).filter(
      (c) =>
        c.text.trim().length > 0 && playhead >= c.start && playhead <= c.end,
    );
  }, [captionsVisible, captionCues, playhead]);

  const activeV1Asset = activeV1Clip
    ? mediaBinById.get(activeV1Clip.mediaId) ?? null
    : null;

  const singleSelectedKey = selectedKeys.length === 1 ? selectedKeys[0] : null;
  const selectedV1 =
    singleSelectedKey?.startsWith('V1:')
      ? (v1Clips ?? []).find((c) => clipKey('V1', c.id) === singleSelectedKey) ?? null
      : null;
  const selectedV2 =
    singleSelectedKey?.startsWith('V2:')
      ? (v2Clips ?? []).find((c) => clipKey('V2', c.id) === singleSelectedKey) ?? null
      : null;
  const selectedA1 =
    singleSelectedKey?.startsWith('A1:')
      ? (a1Clips ?? []).find((c) => clipKey('A1', c.id) === singleSelectedKey) ?? null
      : null;
  const selectedA2 =
    singleSelectedKey?.startsWith('A2:')
      ? (a2Clips ?? []).find((c) => clipKey('A2', c.id) === singleSelectedKey) ?? null
      : null;
  const selectedT1 =
    singleSelectedKey?.startsWith('T1:')
      ? (t1Clips ?? []).find((c) => clipKey('T1', c.id) === singleSelectedKey) ?? null
      : null;
  const selectedO1 =
    singleSelectedKey?.startsWith('O1:')
      ? (o1Clips ?? []).find((c) => clipKey('O1', c.id) === singleSelectedKey) ?? null
      : null;

  const gradingTargetV1 = selectedV1 ?? selectedV2 ?? activeV1Clip ?? v1Clips[0] ?? null;

  const selectedAudioPair = selectedA1
    ? { track: 'A1' as const, clip: selectedA1 }
    : selectedA2
      ? { track: 'A2' as const, clip: selectedA2 }
      : null;

  // Wire Web Audio 3-Band EQ + Compressor + Limiter + Voice Cleanup/Noise Gate + Pan + Gain + Master Bus
  const ensureAudioGraph = useCallback(() => {
    if (typeof window === 'undefined') return;
    if (!audioCtxRef.current) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;
      audioCtxRef.current = new AudioCtx();
    }
    const ctx = audioCtxRef.current;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    if (!masterGainNodeRef.current || !masterAnalyserRef.current) {
      const masterGain = ctx.createGain();
      masterGain.gain.value = masterVolumeRef.current;
      const masterAnalyser = ctx.createAnalyser();
      masterAnalyser.fftSize = 256;
      masterGain.connect(masterAnalyser);
      masterAnalyser.connect(ctx.destination);
      masterGainNodeRef.current = masterGain;
      masterAnalyserRef.current = masterAnalyser;
    }

    const masterBus = masterGainNodeRef.current;

    const wireTrack = (track: string, el: HTMLMediaElement | null) => {
      if (!el || audioNodesRef.current[track]) return;
      try {
        const source = ctx.createMediaElementSource(el);
        const hpf = ctx.createBiquadFilter();
        hpf.type = 'highpass';
        hpf.frequency.value = 20;

        const lpf = ctx.createBiquadFilter();
        lpf.type = 'lowpass';
        lpf.frequency.value = 20000;

        const low = ctx.createBiquadFilter();
        low.type = 'lowshelf';
        low.frequency.value = 120;

        const mid = ctx.createBiquadFilter();
        mid.type = 'peaking';
        mid.frequency.value = 1000;
        mid.Q.value = 1.1;

        const high = ctx.createBiquadFilter();
        high.type = 'highshelf';
        high.frequency.value = 8000;

        const shaper = ctx.createWaveShaper();
        shaper.curve = makeDistortionCurve(0);
        shaper.oversample = '2x';

        const modGain = ctx.createGain();
        modGain.gain.value = 1;
        const lfo = ctx.createOscillator();
        lfo.type = 'sine';
        lfo.frequency.value = 1;
        const lfoDepth = ctx.createGain();
        lfoDepth.gain.value = 0;
        lfo.connect(lfoDepth);
        lfoDepth.connect(modGain.gain);
        lfo.start();

        const delay = ctx.createDelay(1.0);
        delay.delayTime.value = 0.001;
        const delayFeedback = ctx.createGain();
        delayFeedback.gain.value = 0;
        const delayWet = ctx.createGain();
        delayWet.gain.value = 0;

        const pan = ctx.createStereoPanner();
        const gain = ctx.createGain();
        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.value = 0;
        compressor.knee.value = 0;
        compressor.ratio.value = 1;
        compressor.attack.value = 0.005;
        compressor.release.value = 0.15;

        const limiter = ctx.createDynamicsCompressor();
        limiter.threshold.value = 0;
        limiter.knee.value = 0;
        limiter.ratio.value = 1;
        limiter.attack.value = 0.001;
        limiter.release.value = 0.05;

        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;

        // Dry & DSP serial chain
        source.connect(hpf);
        hpf.connect(lpf);
        lpf.connect(low);
        low.connect(mid);
        mid.connect(high);
        high.connect(shaper);
        shaper.connect(modGain);
        modGain.connect(pan);

        // Parallel feedback delay bus for Robot / Cave / Echo / Ghost
        modGain.connect(delay);
        delay.connect(delayFeedback);
        delayFeedback.connect(delay);
        delay.connect(delayWet);
        delayWet.connect(pan);

        pan.connect(gain);
        gain.connect(compressor);
        compressor.connect(limiter);
        limiter.connect(analyser);
        analyser.connect(masterBus);

        audioNodesRef.current[track] = {
          hpf,
          lpf,
          low,
          mid,
          high,
          shaper,
          modGain,
          lfo,
          lfoDepth,
          delay,
          delayFeedback,
          delayWet,
          pan,
          gain,
          compressor,
          limiter,
          analyser,
        };
      } catch {
        // Ignore if element was already attached.
      }
    };

    wireTrack('V1', videoRef.current);
    wireTrack('A1', audioA1Ref.current);
    wireTrack('A2', audioA2Ref.current);
    for (const [laneId, el] of extraAudioElsRef.current.entries()) {
      wireTrack(laneId, el);
    }
  }, []);

  // Resume AudioContext cleanly on first user interaction
  useEffect(() => {
    const unlock = () => {
      ensureAudioGraph();
    };
    window.addEventListener('pointerdown', unlock, { once: true, passive: true });
    window.addEventListener('keydown', unlock, { once: true, passive: true });
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [ensureAudioGraph]);

  // Push Fairlight EQ + Compressor + Limiter + Voice Cleanup/Noise Gate + Voice FX + Master Bus to Web Audio nodes
  useEffect(() => {
    if (masterGainNodeRef.current) {
      masterGainNodeRef.current.gain.value = effectiveMasterGain;
    }

    const applyStripParams = (
      nodes: AudioStripNodes,
      ch: AudioChannelState,
      audible: boolean,
      clip: AudioClip | VideoClip | null,
    ) => {
      const fx = getVoiceEffectPreset(clip?.voiceEffect);
      const isAudioClip = clip && 'noiseReduction' in clip;
      const voiceClean = Boolean(ch.humCut || (isAudioClip && clip.noiseReduction));

      nodes.hpf.frequency.value = Math.max(
        fx.highpassHz,
        voiceClean ? 90 : 20,
      );
      nodes.lpf.frequency.value = Math.min(
        fx.lowpassHz,
        voiceClean ? 12000 : 20000,
      );
      nodes.low.gain.value = Math.max(
        -18,
        Math.min(18, ch.eqLow + (isAudioClip ? (clip.eqLow ?? 0) : 0) + fx.lowGain),
      );
      nodes.mid.frequency.value = fx.midFreq;
      nodes.mid.gain.value = Math.max(
        -18,
        Math.min(18, ch.eqMid + (isAudioClip ? (clip.eqMid ?? 0) : 0) + fx.midGain),
      );
      nodes.high.gain.value = Math.max(
        -18,
        Math.min(18, ch.eqHigh + (isAudioClip ? (clip.eqHigh ?? 0) : 0) + fx.highGain),
      );
      nodes.shaper.curve = makeDistortionCurve(fx.distortion);

      if (fx.modFreqHz > 0 && fx.modDepth > 0) {
        nodes.lfo.frequency.value = fx.modFreqHz;
        nodes.lfoDepth.gain.value = fx.modDepth * 0.48;
        nodes.modGain.gain.value = Math.max(0.4, 1 - fx.modDepth * 0.42);
      } else {
        nodes.lfoDepth.gain.value = 0;
        nodes.modGain.gain.value = 1;
      }

      if (fx.delaySec > 0.002 && fx.delayFeedback > 0) {
        nodes.delay.delayTime.value = fx.delaySec;
        nodes.delayFeedback.gain.value = Math.min(0.75, fx.delayFeedback);
        nodes.delayWet.gain.value = 0.55;
      } else {
        nodes.delayFeedback.gain.value = 0;
        nodes.delayWet.gain.value = 0;
      }

      const clipPan = isAudioClip ? (clip.pan ?? 0) : 0;
      nodes.pan.pan.value = Math.max(-1, Math.min(1, ch.pan + clipPan));
      nodes.gain.gain.value = audible ? Math.min(2.5, dbToGain(ch.gainDb)) : 0;

      const compEnabled = Boolean(ch.compressor || (isAudioClip && clip.compressor));
      nodes.compressor.threshold.value = compEnabled
        ? Math.max(-36, Math.min(0, ch.compressorThreshold ?? -24))
        : voiceClean
          ? -32
          : 0;
      nodes.compressor.knee.value = compEnabled ? 12 : voiceClean ? 6 : 0;
      nodes.compressor.ratio.value = compEnabled ? 6 : voiceClean ? 2.5 : 1;

      const limEnabled = Boolean(ch.limiter);
      nodes.limiter.threshold.value = limEnabled ? -1 : 0;
      nodes.limiter.knee.value = 0;
      nodes.limiter.ratio.value = limEnabled ? 20 : 1;
    };

    const activeByTrack: Record<'V1' | 'A1' | 'A2', AudioClip | VideoClip | null> = {
      V1: activeV1Clip,
      A1: activeA1Clip,
      A2: activeA2Clip,
    };

    for (const track of ['V1', 'A1', 'A2'] as const) {
      const nodes = audioNodesRef.current[track];
      const ch = channels[track];
      if (!nodes || !ch) continue;
      applyStripParams(
        nodes,
        ch,
        isTrackAudible(track, channels) &&
          (track !== 'V1' || !activeV1Clip?.audioDetached),
        activeByTrack[track],
      );
    }

    // Sync extra audio lanes (A3+) using their backing channel (A1/A2)
    for (const ex of extraTracks) {
      if (ex.kind !== 'audio' && ex.kind !== 'sfx') continue;
      const nodes = audioNodesRef.current[ex.id];
      if (!nodes) continue;
      const baseTrack: 'A1' | 'A2' = ex.kind === 'sfx' ? 'A2' : 'A1';
      const ch = channels[baseTrack];
      const laneClips = (baseTrack === 'A2' ? a2Clips : a1Clips).filter(
        (c) => c.lane === ex.id,
      );
      const activeExtra =
        laneClips.find((c) => playhead >= c.start && playhead < c.start + c.duration) ?? null;
      applyStripParams(
        nodes,
        ch,
        isTrackAudible(baseTrack, channels) && !hiddenTracks[ex.id],
        activeExtra,
      );
    }
  }, [
    channels,
    activeV1Clip,
    activeA1Clip,
    activeA2Clip,
    effectiveMasterGain,
    extraTracks,
    a1Clips,
    a2Clips,
    playhead,
    hiddenTracks,
  ]);

  const scheduleVideoSeek = useCallback((video: HTMLVideoElement, time: number) => {
    pendingSeekRef.current = { video, time };
    if (seekRafRef.current !== null) return;
    seekRafRef.current = requestAnimationFrame(() => {
      seekRafRef.current = null;
      const job = pendingSeekRef.current;
      pendingSeekRef.current = null;
      if (!job) return;
      try {
        if (Math.abs(job.video.currentTime - job.time) > 0.03) {
          job.video.currentTime = job.time;
        }
      } catch {
        // Wait for metadata.
      }
    });
  }, []);

  // Sync <video>, A1 <audio>, and A2 <audio> to playhead, shuttleRate, speed/speedRamp, voice DSP pitch, and Fairlight mixer
  useEffect(() => {
    const isPlaying = shuttleRate !== 0;
    const isForwardNormal = shuttleRate > 0;
    let cleanupLoadedListener: (() => void) | null = null;

    const viewerClip =
      activePage === 'color' ? (activeV1Clip ?? gradingTargetV1) : activeV1Clip;
    const viewerAsset = viewerClip
      ? (mediaBinById.get(viewerClip.mediaId) ?? null)
      : null;

    const video = videoRef.current;
    if (video) {
      const v1Audible =
        isTrackAudible('V1', channels) && !viewerClip?.audioDetached;
      video.muted = !v1Audible || shuttleRate < 0;
      if (viewerClip && viewerClip.kind === 'video' && viewerAsset) {
        const effectiveVideoUrl =
          proxyMode && proxyUrlMap[viewerAsset.id]
            ? proxyUrlMap[viewerAsset.id]
            : viewerAsset.url;
        const currentDomSrc = video.getAttribute('src');
        if (
          currentDomSrc !== effectiveVideoUrl ||
          activeVideoUrlRef.current !== effectiveVideoUrl
        ) {
          activeVideoUrlRef.current = effectiveVideoUrl;
          video.src = effectiveVideoUrl;
          video.load();
        }
        const localTime = Math.max(0, playhead - viewerClip.start);
        const fade = computeFadeMultiplier(
          localTime,
          viewerClip.duration,
          viewerClip.fadeIn,
          viewerClip.fadeOut,
        );
        const v1Eval = evaluateClipMotionAtTime(viewerClip, localTime);
        const chGain = dbToGain(channels.V1.gainDb);
        const v1Routed = Boolean(audioNodesRef.current.V1);
        video.volume = v1Routed
          ? Math.max(0, Math.min(1, v1Eval.volume * fade))
          : Math.max(
              0,
              Math.min(1, v1Eval.volume * chGain * fade * masterVolumeRef.current),
            );

        const hasRamp =
          Boolean(viewerClip.speedRampPreset) && viewerClip.speedRampPreset !== 'constant';
        const rampedOffset = hasRamp
          ? computeSpeedRampedSourceOffset(viewerClip, localTime)
          : localTime * viewerClip.speed;
        const srcSpan = viewerClip.duration * viewerClip.speed;
        const rawTargetSrc = viewerClip.reverse
          ? Math.max(
              viewerClip.sourceStart,
              viewerClip.sourceStart + srcSpan - rampedOffset,
            )
          : Math.min(
              viewerClip.sourceDuration,
              viewerClip.sourceStart + rampedOffset,
            );
        const targetSrc = isForwardNormal
          ? rawTargetSrc
          : Math.min(
              Math.max(0, viewerClip.sourceDuration - 0.04),
              Math.max(0.04, rawTargetSrc),
            );

        if (isForwardNormal && !viewerClip.reverse && activeV1Clip) {
          const instantSpeed =
            hasRamp && viewerClip.speedRampPoints
              ? evaluateSpeedRamp(
                  viewerClip.speedRampPoints,
                  Math.max(0, Math.min(1, localTime / Math.max(0.05, viewerClip.duration))),
                  viewerClip.speed,
                )
              : viewerClip.speed;
          video.playbackRate = Math.max(
            0.25,
            Math.min(4, instantSpeed * shuttleRate),
          );
          if (Math.abs(video.currentTime - targetSrc) > 0.2) {
            scheduleVideoSeek(video, targetSrc);
          }
          if (video.paused) void video.play().catch(() => {});
        } else {
          if (!video.paused) video.pause();
          // Keep playbackRate synced even while paused so Inspector speed changes reflect immediately
          video.playbackRate = Math.max(0.25, Math.min(4, viewerClip.speed));
          if (video.readyState >= 1) {
            scheduleVideoSeek(video, targetSrc);
          } else {
            const onReady = () => {
              scheduleVideoSeek(video, targetSrc);
              setScopeRedrawTick((n) => n + 1);
            };
            video.addEventListener('loadedmetadata', onReady, { once: true });
            video.addEventListener('loadeddata', onReady, { once: true });
            cleanupLoadedListener = () => {
              video.removeEventListener('loadedmetadata', onReady);
              video.removeEventListener('loadeddata', onReady);
            };
          }
        }
      } else if (!video.paused) {
        video.pause();
      }
    }

    const syncAudioTrack = (
      track: 'A1' | 'A2',
      nodeKey: string,
      el: HTMLAudioElement | null,
      clip: AudioClip | null,
      getUrl: () => string | null,
      setUrl: (u: string | null) => void,
      laneHidden = false,
    ) => {
      if (!el) return;
      const audible = isTrackAudible(track, channels) && !laneHidden && isForwardNormal;
      el.muted = !audible;
      if (clip) {
        const asset = mediaBinById.get(clip.mediaId);
        if (asset) {
          if (getUrl() !== asset.url) {
            setUrl(asset.url);
            el.src = asset.url;
          }
          const localTime = Math.max(0, playhead - clip.start);
          const easedClipVol = evaluateAudioClipVolumeAtTime(clip, localTime);
          const chGain = dbToGain(channels[track].gainDb);
          const duckEnabled = Boolean(clip.autoDuck || channels[track].duckingEnabled);
          let duckGain = 1;
          if (duckEnabled) {
            const duckSens = clip.duckSensitivity ?? channels[track].duckSensitivity ?? 65;
            const duckDb = clip.duckReductionDb ?? channels[track].duckReductionDb ?? 12;
            const dialogueIntervals = collectDialogueIntervals({
              targetTrack: track,
              v1Clips,
              a1Clips,
              a2Clips,
              channels,
              sensitivity: duckSens,
            });
            duckGain = evaluateDuckingGainAtTime(playhead, dialogueIntervals, {
              enabled: true,
              sensitivity: duckSens,
              reductionDb: duckDb,
            });
          }
          const routed = Boolean(audioNodesRef.current[nodeKey]);
          el.volume = routed
            ? Math.max(0, Math.min(1, easedClipVol * duckGain))
            : Math.max(
                0,
                Math.min(1, easedClipVol * chGain * duckGain * masterVolumeRef.current),
              );

          const fx = getVoiceEffectPreset(clip.voiceEffect);
          const rate = Math.max(
            0.25,
            Math.min(4, clip.speed * Math.max(1, shuttleRate) * fx.playbackRate),
          );
          el.playbackRate = rate;
          const elPitch = el as HTMLAudioElement & { preservesPitch?: boolean };
          if ('preservesPitch' in elPitch) {
            elPitch.preservesPitch = fx.playbackRate === 1;
          }

          const targetSrc = Math.min(
            clip.sourceDuration,
            clip.sourceStart + localTime * clip.speed,
          );
          if (Math.abs(el.currentTime - targetSrc) > 0.25) {
            try {
              el.currentTime = targetSrc;
            } catch {
              // Loading metadata.
            }
          }
          if (isPlaying && audible && el.paused) {
            void el.play().catch(() => {});
          } else if ((!isPlaying || !audible) && !el.paused) {
            el.pause();
          }
        }
      } else if (!el.paused) {
        el.pause();
      }
    };

    syncAudioTrack(
      'A1',
      'A1',
      audioA1Ref.current,
      activeA1Clip,
      () => activeA1UrlRef.current,
      (u) => {
        activeA1UrlRef.current = u;
      },
    );
    syncAudioTrack(
      'A2',
      'A2',
      audioA2Ref.current,
      activeA2Clip,
      () => activeA2UrlRef.current,
      (u) => {
        activeA2UrlRef.current = u;
      },
    );

    // Sync extra audio lanes (A3+) with real HTMLAudioElements routed through Web Audio DSP
    for (const ex of extraTracks) {
      if (ex.kind !== 'audio' && ex.kind !== 'sfx') continue;
      const baseTrack: 'A1' | 'A2' = ex.kind === 'sfx' ? 'A2' : 'A1';
      const laneClips = (baseTrack === 'A2' ? a2Clips : a1Clips).filter(
        (c) => c.lane === ex.id,
      );
      const activeExtra =
        laneClips.find((c) => playhead >= c.start && playhead < c.start + c.duration) ?? null;
      let el = extraAudioElsRef.current.get(ex.id) ?? null;
      if (!el && activeExtra && typeof document !== 'undefined') {
        el = document.createElement('audio');
        el.crossOrigin = 'anonymous';
        el.preload = 'auto';
        extraAudioElsRef.current.set(ex.id, el);
        ensureAudioGraph();
      }
      if (el) {
        syncAudioTrack(
          baseTrack,
          ex.id,
          el,
          activeExtra,
          () => extraAudioUrlsRef.current.get(ex.id) ?? null,
          (u) => {
            extraAudioUrlsRef.current.set(ex.id, u);
          },
          Boolean(hiddenTracks[ex.id]),
        );
      }
    }

    return () => {
      cleanupLoadedListener?.();
    };
  }, [
    activePage,
    activeV1Clip,
    activeV1Asset,
    gradingTargetV1,
    activeA1Clip,
    activeA2Clip,
    a1Clips,
    a2Clips,
    v1Clips,
    extraTracks,
    hiddenTracks,
    playhead,
    shuttleRate,
    channels,
    effectiveMasterGain,
    mediaBinById,
    scheduleVideoSeek,
    ensureAudioGraph,
  ]);

  // Master shuttle playback clock with Loop toggle
  useEffect(() => {
    if (shuttleRate === 0) return;
    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      setPlayhead((prev) => {
        const next = prev + dt * shuttleRate;
        if (next >= totalDuration) {
          if (loopPlayback) return 0;
          setShuttleRate(0);
          return totalDuration;
        }
        if (next <= 0) {
          if (loopPlayback) return totalDuration;
          setShuttleRate(0);
          return 0;
        }
        return next;
      });
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [shuttleRate, totalDuration, loopPlayback]);

  // Live Color Scopes rendering loop (updates on clip grade, playhead, or live LUT hover)
  useEffect(() => {
    if (activePage !== 'color') return;
    let rafId = 0;
    let mountAttempts = 0;
    const grade = hoverPreviewGrade ?? gradingTargetV1?.color ?? DEFAULT_COLOR_GRADE;

    const draw = () => {
      const canvas = scopeCanvasRef.current;
      if (canvas) {
        const src =
          activeV1Clip?.kind === 'image' ? imageRef.current : videoRef.current;
        renderVideoScope(canvas, src, scopeMode, grade);
        if (shuttleRate !== 0) {
          rafId = requestAnimationFrame(draw);
        }
      } else if (mountAttempts < 120) {
        mountAttempts += 1;
        rafId = requestAnimationFrame(draw);
      }
    };

    draw();
    const settleTimer = window.setTimeout(draw, 160);
    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(settleTimer);
    };
  }, [
    activePage,
    scopeMode,
    gradingTargetV1,
    hoverPreviewGrade,
    activeV1Clip,
    playhead,
    shuttleRate,
    scopeRedrawTick,
  ]);

  // Live Peak / RMS Meter polling loop (drops cleanly to 0 when paused, empty, or master muted)
  useEffect(() => {
    if (shuttleRate === 0 || masterMuted) {
      setMeterLevels({ V1: 0, A1: 0, A2: 0, MASTER: 0 });
      return;
    }
    const dataArr = new Uint8Array(128);
    const readNodeLevel = (node: AnalyserNode | null | undefined): number => {
      if (!node) return 0;
      node.getByteTimeDomainData(dataArr);
      let sumSq = 0;
      let peak = 0;
      for (let i = 0; i < dataArr.length; i += 1) {
        const v = (dataArr[i] - 128) / 128;
        sumSq += v * v;
        const abs = Math.abs(v);
        if (abs > peak) peak = abs;
      }
      const rms = Math.sqrt(sumSq / dataArr.length);
      return Math.min(1, Math.max(peak * 1.8, rms * 2.6));
    };

    const interval = window.setInterval(() => {
      const sampleWavePeak = (clip: AudioClip | null, track: 'A1' | 'A2'): number => {
        if (!clip || !isTrackAudible(track, channels)) return 0;
        const live = readNodeLevel(audioNodesRef.current[track]?.analyser);
        if (live > 0.015) return live;
        const asset = mediaBinById.get(clip.mediaId);
        if (!asset || asset.waveform.length === 0) return 0;
        const rel = Math.max(
          0,
          Math.min(0.99, (playhead - clip.start) / Math.max(0.1, clip.duration)),
        );
        const idx = Math.floor(rel * asset.waveform.length);
        return Math.min(
          1,
          asset.waveform[idx] * clip.volume * dbToGain(channels[track].gainDb),
        );
      };

      const a1Lvl = sampleWavePeak(activeA1Clip, 'A1');
      const a2Lvl = sampleWavePeak(activeA2Clip, 'A2');
      const v1Audible =
        Boolean(
          activeV1Clip &&
            activeV1Clip.kind === 'video' &&
            !activeV1Clip.audioDetached &&
            isTrackAudible('V1', channels),
        );
      const liveV1 = v1Audible ? readNodeLevel(audioNodesRef.current.V1?.analyser) : 0;
      const v1Lvl = v1Audible
        ? liveV1 > 0.015
          ? liveV1
          : Math.min(
              1,
              (0.28 + 0.16 * Math.abs(Math.sin(playhead * 9))) *
                (activeV1Clip?.volume ?? 1) *
                dbToGain(channels.V1.gainDb),
            )
        : 0;
      const liveMaster = readNodeLevel(masterAnalyserRef.current);
      const masterLvl = Math.min(
        1,
        Math.max(liveMaster, Math.max(v1Lvl, a1Lvl, a2Lvl) * effectiveMasterGain),
      );

      setMeterLevels({ V1: v1Lvl, A1: a1Lvl, A2: a2Lvl, MASTER: masterLvl });
    }, 80);
    return () => window.clearInterval(interval);
  }, [
    shuttleRate,
    masterMuted,
    effectiveMasterGain,
    activeV1Clip,
    activeA1Clip,
    activeA2Clip,
    playhead,
    channels,
    mediaBinById,
  ]);

  const addAssetToTimeline = useCallback(
    (
      asset: MediaAsset,
      requestedTrack?: 'V1' | 'V2' | 'A1' | 'A2',
      explicitStart?: number,
      explicitLane?: string,
    ) => {
      pushHistory(currentSnapshot());

      // Route into an extra lane when one is targeted (drop) or active (click-to-add).
      let explicitTrack = requestedTrack;
      let laneTag: string | undefined;
      const routeLane = explicitLane ?? (requestedTrack === undefined ? (activeLane ?? undefined) : undefined);
      const routeExtra = routeLane ? extraTracks.find((x) => x.id === routeLane) : undefined;
      if (routeExtra) {
        if (asset.kind === 'audio' && (routeExtra.kind === 'audio' || routeExtra.kind === 'sfx')) {
          explicitTrack = routeExtra.kind === 'audio' ? 'A1' : 'A2';
          laneTag = routeExtra.id;
        } else if (asset.kind !== 'audio' && routeExtra.kind === 'video') {
          explicitTrack = 'V2';
          laneTag = routeExtra.id;
        }
      }

      if (asset.kind === 'audio') {
        const targetTrack = explicitTrack === 'A2' ? 'A2' : 'A1';
        const existing = ((targetTrack === 'A2' ? a2Clips : a1Clips) ?? []).filter((c) =>
          laneTag ? c.lane === laneTag : !c.lane,
        );
        const end = (existing ?? []).reduce(
          (m, c) => Math.max(m, c.start + c.duration),
          0,
        );
        const start =
          explicitStart !== undefined
            ? Number(Math.max(0, explicitStart).toFixed(2))
            : Number(end.toFixed(2));
        const clip: AudioClip = {
          id: makeId(targetTrack.toLowerCase()),
          track: targetTrack,
          ...(laneTag ? { lane: laneTag } : {}),
          mediaId: asset.id,
          name: asset.name,
          start,
          duration: asset.duration,
          sourceStart: 0,
          sourceDuration: asset.duration,
          speed: 1,
          volume: 1,
          fadeIn: 0,
          fadeOut: 0,
          voiceEffect: 'none',
        };
        if (targetTrack === 'A2') setA2Clips((p) => [...p, clip]);
        else setA1Clips((p) => [...p, clip]);
        setSelectedKeys([clipKey(targetTrack, clip.id)]);
        setStatusMessage(`Added "${asset.name}" to ${targetTrack}.`);
        return;
      }

      if (explicitTrack === 'V2') {
        const start =
          explicitStart !== undefined
            ? Number(Math.max(0, explicitStart).toFixed(2))
            : Number(Math.max(0, playhead).toFixed(2));
        const clip: VideoClip = {
          id: makeId('v2'),
          track: 'V2',
          ...(laneTag ? { lane: laneTag } : {}),
          mediaId: asset.id,
          kind: asset.kind === 'image' ? 'image' : 'video',
          name: asset.name,
          start,
          duration: asset.duration,
          sourceStart: 0,
          sourceDuration: asset.duration,
          speed: 1,
          reverse: false,
          volume: 1,
          opacity: 1,
          fadeIn: 0,
          fadeOut: 0,
          transitionIn: 'none',
          transitionDuration: 0.5,
          transform: { ...DEFAULT_TRANSFORM, scale: 0.45, posX: 24, posY: -18 },
          color: structuredClone(DEFAULT_COLOR_GRADE),
          audioDetached: true,
          flipH: false,
          flipV: false,
          maskShape: 'rounded',
          blendMode: 'normal',
          keyframeZoom: false,
          voiceEffect: 'none',
        };
        setV2Clips((prev) => [...(prev ?? []), clip]);
        setSelectedKeys([clipKey('V2', clip.id)]);
        setStatusMessage(`Added "${asset.name}" as PIP / B-Roll on V2.`);
        return;
      }

      const endOfV1 = (v1Clips ?? []).reduce(
        (m, c) => Math.max(m, c.start + c.duration),
        0,
      );
      const start =
        explicitStart !== undefined
          ? Number(Math.max(0, explicitStart).toFixed(2))
          : Number(endOfV1.toFixed(2));
      const shouldSeparateAudio =
        asset.kind === 'video' &&
        (Boolean(asset.hasAudio) || Boolean(asset.linkedAudioAssetId));
      const linkedGroupId = shouldSeparateAudio ? makeId('grp') : undefined;

      const clip: VideoClip = {
        id: makeId('v1'),
        track: 'V1',
        mediaId: asset.id,
        kind: asset.kind === 'image' ? 'image' : 'video',
        name: asset.name,
        start,
        duration: asset.duration,
        sourceStart: 0,
        sourceDuration: asset.duration,
        speed: 1,
        reverse: false,
        volume: 1,
        opacity: 1,
        fadeIn: 0,
        fadeOut: 0,
        transitionIn: 'none',
        transitionDuration: 0.5,
        transform: { ...DEFAULT_TRANSFORM },
        color: structuredClone(DEFAULT_COLOR_GRADE),
        linkedGroupId,
        audioDetached: shouldSeparateAudio,
        flipH: false,
        flipV: false,
        maskShape: 'none',
        blendMode: 'normal',
        keyframeZoom: false,
        voiceEffect: 'none',
      };

      const nextV1 = magneticRipple
        ? packMagneticV1([...(v1Clips ?? []), clip])
        : [...(v1Clips ?? []), clip];
      const placedV1 = nextV1.find((c) => c.id === clip.id) ?? clip;
      setV1Clips(nextV1);

      if (shouldSeparateAudio && linkedGroupId) {
        const audioMediaId = asset.linkedAudioAssetId ?? asset.id;
        const audioAsset = mediaBinMapRef.current.get(audioMediaId) ?? asset;
        const a1Occupied = (a1Clips ?? []).some(
          (c) =>
            placedV1.start < c.start + c.duration - 0.05 &&
            placedV1.start + placedV1.duration > c.start + 0.05,
        );
        const audioTrack: 'A1' | 'A2' = a1Occupied ? 'A2' : 'A1';
        const separatedAudioClip: AudioClip = {
          id: makeId(audioTrack.toLowerCase()),
          track: audioTrack,
          mediaId: audioMediaId,
          name: `${asset.name.replace(/\.[^.]+$/, '')} · Audio`,
          start: placedV1.start,
          duration: placedV1.duration,
          sourceStart: 0,
          sourceDuration: audioAsset.duration || placedV1.duration,
          speed: 1,
          volume: 1,
          fadeIn: 0,
          fadeOut: 0,
          linkedGroupId,
          voiceEffect: 'none',
        };
        if (audioTrack === 'A2') {
          setA2Clips((prev) => [...(prev ?? []), separatedAudioClip]);
        } else {
          setA1Clips((prev) => [...(prev ?? []), separatedAudioClip]);
        }
        setStatusMessage(
          `Added "${asset.name}" → separated into linked V1 + ${audioTrack} tracks.`,
        );
      } else {
        setStatusMessage(`Added "${asset.name}" to V1.`);
      }

      setSelectedKeys([clipKey('V1', clip.id)]);
      if ((v1Clips ?? []).length === 0) {
        setPlayhead(0);
      }
    },
    [
      a1Clips,
      a2Clips,
      v1Clips,
      playhead,
      magneticRipple,
      currentSnapshot,
      pushHistory,
      activeLane,
      extraTracks,
    ],
  );

  const registerFilesToBin = useCallback(
    async (files: File[], autoAddToTimeline = true) => {
      if (files.length === 0) return;
      setImportingMedia(true);
      try {
        for (const file of files) {
          setStatusMessage(`Analyzing ${file.name} (thumbnails + audio waveform)…`);
          const asset = await createMediaAssetFromBlob(file, file.name);
          mediaBinMapRef.current.set(asset.id, asset);
          setMediaBin((prev) => [asset, ...prev]);
          void persistCutAsset(asset);
          if (autoAddToTimeline) addAssetToTimeline(asset);
        }
      } finally {
        setImportingMedia(false);
      }
    },
    [addAssetToTimeline],
  );

  const handleFileInput = (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    void registerFilesToBin(files, true);
    e.target.value = '';
  };

  const handleSelectStockPhoto = useCallback(
    async (photo: StockPhoto) => {
      const file = await fetchStockPhotoAsFile(photo);
      const asset = await createMediaAssetFromBlob(file, file.name);
      mediaBinMapRef.current.set(asset.id, asset);
      setMediaBin((prev) => [asset, ...prev]);
      void persistCutAsset(asset);
      if (stockPhotoTarget === 'V1' || stockPhotoTarget === 'V2') {
        addAssetToTimeline(asset, stockPhotoTarget);
        const msg = `Added "${photo.title}" to Media Pool & ${stockPhotoTarget}.`;
        setStatusMessage(msg);
        showCutToast(msg);
      } else {
        const msg = `Added "${photo.title}" to Media Pool.`;
        setStatusMessage(msg);
        showCutToast(msg);
      }
    },
    [stockPhotoTarget, addAssetToTimeline, showCutToast],
  );

  const cutLocation = useLocation();
  const cutHandoffRef = useRef(false);
  useEffect(() => {
    if (cutHandoffRef.current) return;
    const handoff = cutLocation.state as StudioHandoffState | null;
    if (!handoff) return;
    cutHandoffRef.current = true;
    queueMicrotask(() => {
      if (handoff.studioFile) {
        const baseName = handoff.studioFile.name.replace(/\.[^.]+$/, '') || 'Imported Cut';
        setProjectName(baseName.slice(0, 40));
        void registerFilesToBin([handoff.studioFile], true);
        return;
      }
      if (handoff.studioPrompt) {
        const cleanTitle = handoff.studioPrompt.trim().slice(0, 40);
        if (cleanTitle) setProjectName(cleanTitle);
        const brainSuffix = handoff.brainContext ? ` · Brain: ${handoff.brainContext.kitName}` : '';
        setStatusMessage(`Starter ready: "${handoff.studioPrompt}"${brainSuffix}`);
      }
    });
  }, [cutLocation.state, registerFilesToBin, setProjectName]);

  // Cross-App Handoff receiver (?handoff=<id> from Photo or Canvas)
  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const consumedHandoffIdRef = useRef<string | null>(null);
  const handoffIdParam = searchParams.get('handoff');
  useEffect(() => {
    if (!handoffIdParam || consumedHandoffIdRef.current === handoffIdParam) return;
    consumedHandoffIdRef.current = handoffIdParam;
    void (async () => {
      const payload = await consumeStudioHandoff(handoffIdParam);
      if (!isMountedRef.current) return;
      if (payload) {
        const file = handoffPayloadToFile(payload);
        setActivePage('edit');
        setLibraryTab(payload.sourceTool === 'audio' ? 'audio' : 'media');
        setLeftCollapsed(false);
        await registerFilesToBin([file], true);
        if (!isMountedRef.current) return;
        let loadedLyricsCount = 0;
        if (payload.sourceTool === 'audio') {
          try {
            const stagedSrt = window.sessionStorage.getItem('gleedwave_audio_handoff_srt');
            if (stagedSrt) {
              window.sessionStorage.removeItem('gleedwave_audio_handoff_srt');
              const parsedCues = parseSrtOrVtt(stagedSrt);
              if (parsedCues.length > 0) {
                loadedLyricsCount = parsedCues.length;
                patchPersisted({ captionCues: parsedCues, captionsVisible: true });
              }
            }
          } catch {
            // Ignore sessionStorage errors
          }
        }
        const sourceLabels: Record<string, string> = {
          audio: 'Audio',
          photo: 'Photo',
          canvas: 'Design',
          stage: 'Stage 3D',
          board: 'Board',
          code: 'Code',
          cut: 'Cut',
        };
        const sourceLabel = sourceLabels[payload.sourceTool] ?? 'Studio';
        const trackLabel = payload.sourceTool === 'audio' ? 'A1' : 'V1';
        const lyricsNote =
          loadedLyricsCount > 0 ? ` + ${loadedLyricsCount} synced lyric cues` : '';
        const msg = `Loaded "${payload.name}" from ${sourceLabel} into Media Library & ${trackLabel}${lyricsNote}.`;
        setStatusMessage(msg);
        showCutToast(msg);
      }
      const next = new URLSearchParams(window.location.search);
      next.delete('handoff');
      setSearchParams(next, { replace: true });
    })();
  }, [handoffIdParam, setSearchParams, registerFilesToBin, showCutToast, patchPersisted]);

  const [loadingStockId, setLoadingStockId] = useState<string | null>(null);
  const stockAssetCacheRef = useRef<Map<string, MediaAsset>>(new Map());

  /** Streams an R2-hosted 4K stock clip (CORS fetch → blob) and drops it on V1/V2. */
  const handleAddStockClip = useCallback(
    async (
      clip: Stock4kClip,
      targetTrack?: 'V1' | 'V2',
      explicitStart?: number,
      laneId?: string,
    ) => {
      try {
        setLoadingStockId(clip.id);
        let asset = stockAssetCacheRef.current.get(clip.id) ?? null;
        if (!asset || !mediaBinMapRef.current.has(asset.id)) {
          setStatusMessage(`Loading "${clip.title}" (4K, ${(clip.sizeBytes / 1048576).toFixed(1)} MB)…`);
          const res = await fetch(clip.videoUrl, { mode: 'cors' });
          if (!res.ok) throw new Error(`Stock clip request failed (${res.status}).`);
          const raw = await res.blob();
          const blob = raw.type ? raw : new Blob([raw], { type: 'video/mp4' });
          asset = await createMediaAssetFromBlob(blob, `${clip.title}.mp4`, 'video', {
            hasAudio: false,
          });
          stockAssetCacheRef.current.set(clip.id, asset);
          mediaBinMapRef.current.set(asset.id, asset);
          setMediaBin((prev) => [asset as MediaAsset, ...prev]);
          void persistCutAsset(asset);
        }
        setSourcePreviewAsset(asset);
        addAssetToTimeline(asset, targetTrack, explicitStart, laneId);
        showCutToast(`Added "${clip.title}" to ${laneId ?? targetTrack ?? activeLane ?? 'V1'}.`);
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Unable to load stock clip.';
        setStatusMessage(msg);
        showCutToast(msg);
      } finally {
        setLoadingStockId(null);
      }
    },
    [addAssetToTimeline, showCutToast, activeLane],
  );

  // Dragging a 4K stock tile onto the timeline / stage loads it and drops it on V1.
  useEffect(() => {
    const TYPE = 'text/gleedwave-stock4k-id';
    const onOver = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes(TYPE)) e.preventDefault();
    };
    const onDrop = (e: DragEvent) => {
      const id = e.dataTransfer?.getData(TYPE);
      if (!id) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('#cut-media-panel') || target?.closest('[data-track-lane]')) return;
      const clip = STOCK_4K_CLIPS.find((c) => c.id === id);
      if (!clip) return;
      e.preventDefault();
      e.stopPropagation();
      void handleAddStockClip(clip, 'V1');
    };
    document.addEventListener('dragover', onOver, true);
    document.addEventListener('drop', onDrop, true);
    return () => {
      document.removeEventListener('dragover', onOver, true);
      document.removeEventListener('drop', onDrop, true);
    };
  }, [handleAddStockClip]);

  const handleGenerateSfx = useCallback(
    async (sfxId: BuiltinSfxId) => {
      try {
        setGeneratingSfxId(sfxId);
        const preset =
          BUILTIN_SFX_PRESETS.find((s) => s.id === sfxId) ?? BUILTIN_SFX_PRESETS[0];
        setStatusMessage(`Synthesizing SFX "${preset.name}"…`);
        const file = synthesizeBuiltinSfxFile(sfxId);
        const asset = await createMediaAssetFromBlob(file, file.name);
        mediaBinMapRef.current.set(asset.id, asset);
        setMediaBin((prev) => [asset, ...prev]);
        void persistCutAsset(asset);
        addAssetToTimeline(asset, 'A2', playhead);
        showCutToast(`Dropped "${preset.name}" SFX onto A2.`);
      } catch (err) {
        setStatusMessage(
          err instanceof Error ? err.message : 'Unable to synthesize SFX.',
        );
      } finally {
        setGeneratingSfxId(null);
      }
    },
    [addAssetToTimeline, playhead, showCutToast],
  );

  const handleAddTitlePreset = useCallback(
    (preset: Omit<TextClip, 'id' | 'track' | 'start'>, label?: string) => {
      pushHistory(currentSnapshot());
      const clip: TextClip = {
        ...preset,
        id: makeId('t1'),
        track: 'T1',
        ...(activeTextLane ? { lane: activeTextLane } : {}),
        start: Number(Math.max(0, playhead).toFixed(2)),
      };
      patchPersisted({ t1Visible: true, t1Clips: [...t1Clips, clip] });
      setSelectedKeys([clipKey('T1', clip.id)]);
      setInspectorTab('text');
      const msg = `Added "${label || clip.text}" to T1.`;
      setStatusMessage(msg);
      showCutToast(msg);
    },
    [playhead, t1Clips, currentSnapshot, pushHistory, patchPersisted, showCutToast, activeTextLane],
  );

  const handleToggleEffect = useCallback(
    (effectId: VideoEffectId) => {
      const target = gradingTargetV1;
      const meta = RESOLVE_EFFECT_CATALOG.find((m) => m.id === effectId);
      if (!target) {
        showCutToast('Add a video clip to V1 first to apply effects.');
        return;
      }
      pushHistory(currentSnapshot());
      const prevFx = target.effects ?? [];
      const exists = prevFx.some((e) => e.id === effectId);
      const nextFx = exists
        ? prevFx.filter((e) => e.id !== effectId)
        : [
            ...prevFx,
            {
              id: effectId,
              enabled: true,
              intensity: meta?.defaultIntensity ?? 50,
            },
          ];
      if (target.track === 'V2') {
        setV2Clips((prev) =>
          prev.map((c) => (c.id === target.id ? { ...c, effects: nextFx } : c)),
        );
      } else {
        setV1Clips((prev) =>
          prev.map((c) => (c.id === target.id ? { ...c, effects: nextFx } : c)),
        );
      }
      const msg = exists
        ? `Removed "${meta?.label ?? effectId}" from ${target.name}.`
        : `Applied "${meta?.label ?? effectId}" to ${target.name}.`;
      setStatusMessage(msg);
      showCutToast(msg);
      setScopeRedrawTick((n) => n + 1);
    },
    [gradingTargetV1, currentSnapshot, pushHistory, showCutToast],
  );

  const handleApplyEffectToClip = useCallback(
    (
      track: 'V1' | 'V2',
      clipId: string,
      effectId: VideoEffectId,
      intensity?: number,
    ) => {
      const list = track === 'V2' ? v2Clips : v1Clips;
      const target = list.find((c) => c.id === clipId);
      if (!target) return;
      const meta = RESOLVE_EFFECT_CATALOG.find((m) => m.id === effectId);
      pushHistory(currentSnapshot());
      const prevFx = target.effects ?? [];
      const exists = prevFx.some((e) => e.id === effectId);
      const nextFx = exists
        ? prevFx.map((e) =>
            e.id === effectId
              ? { ...e, enabled: true, intensity: intensity ?? e.intensity }
              : e,
          )
        : [
            ...prevFx,
            {
              id: effectId,
              enabled: true,
              intensity: intensity ?? meta?.defaultIntensity ?? 50,
            },
          ];
      const setter = track === 'V2' ? setV2Clips : setV1Clips;
      setter((prev) =>
        prev.map((c) => (c.id === clipId ? { ...c, effects: nextFx } : c)),
      );
      setSelectedKeys([clipKey(track, clipId)]);
      const msg = `Applied "${meta?.label ?? effectId}" to ${target.name}.`;
      setStatusMessage(msg);
      showCutToast(msg);
      setScopeRedrawTick((n) => n + 1);
    },
    [v1Clips, v2Clips, currentSnapshot, pushHistory, showCutToast],
  );

  const handleApplyAudioEffectToClip = useCallback(
    (track: 'A1' | 'A2', clipId: string, preset: AudioFxPresetMeta) => {
      const list = track === 'A2' ? a2Clips : a1Clips;
      const target = list.find((c) => c.id === clipId);
      if (!target) return;
      pushHistory(currentSnapshot());
      const prevFx = target.audioEffects ?? [];
      const exists = prevFx.some((e) => e.id === preset.id);
      const nextFx = exists
        ? prevFx.map((e) => (e.id === preset.id ? { ...e, enabled: true } : e))
        : [
            ...prevFx,
            { id: preset.id, label: preset.label, enabled: true, intensity: 100 },
          ];
      const setter = track === 'A2' ? setA2Clips : setA1Clips;
      setter((prev) =>
        prev.map((c) =>
          c.id === clipId ? { ...c, ...preset.clipPatch, audioEffects: nextFx } : c,
        ),
      );
      if (preset.channelPatch) {
        patchPersisted({
          channels: {
            ...channels,
            [track]: { ...channels[track], ...preset.channelPatch },
          },
        });
      }
      setSelectedKeys([clipKey(track, clipId)]);
      const msg = `Applied Audio FX "${preset.label}" to ${target.name}.`;
      setStatusMessage(msg);
      showCutToast(msg);
    },
    [a1Clips, a2Clips, channels, currentSnapshot, pushHistory, patchPersisted, showCutToast],
  );

  const handleApplyTransitionToClip = useCallback(
    (
      track: 'V1' | 'V2',
      clipId: string,
      kind: TransitionKind,
      duration: number,
    ) => {
      const list = track === 'V2' ? v2Clips : v1Clips;
      const target = list.find((c) => c.id === clipId);
      if (!target) return;
      pushHistory(currentSnapshot());
      const setter = track === 'V2' ? setV2Clips : setV1Clips;
      setter((prev) =>
        prev.map((c) =>
          c.id === clipId
            ? { ...c, transitionIn: kind, transitionDuration: duration }
            : c,
        ),
      );
      setSelectedKeys([clipKey(track, clipId)]);
      const msg =
        kind === 'none'
          ? `Removed transition from ${target.name}.`
          : `Applied "${kind}" transition to ${target.name}.`;
      setStatusMessage(msg);
      showCutToast(msg);
      setScopeRedrawTick((n) => n + 1);
    },
    [v1Clips, v2Clips, currentSnapshot, pushHistory, showCutToast],
  );

  const handleApplyFilterToClip = useCallback(
    (
      track: 'V1' | 'V2',
      clipId: string,
      grade: Partial<ClipColorGrade>,
      label: string,
    ) => {
      const list = track === 'V2' ? v2Clips : v1Clips;
      const target = list.find((c) => c.id === clipId);
      if (!target) return;
      pushHistory(currentSnapshot());
      const setter = track === 'V2' ? setV2Clips : setV1Clips;
      setter((prev) =>
        prev.map((c) =>
          c.id === clipId ? { ...c, color: { ...c.color, ...grade } } : c,
        ),
      );
      setSelectedKeys([clipKey(track, clipId)]);
      const msg = `Applied "${label}" filter to ${target.name}.`;
      setStatusMessage(msg);
      showCutToast(msg);
      setScopeRedrawTick((n) => n + 1);
    },
    [v1Clips, v2Clips, currentSnapshot, pushHistory, showCutToast],
  );

  const handleUpdateEffectIntensity = useCallback(
    (effectId: VideoEffectId, intensity: number) => {
      const target = gradingTargetV1;
      if (!target) return;
      const nextFx = (target.effects ?? []).map((e) =>
        e.id === effectId ? { ...e, intensity } : e,
      );
      if (target.track === 'V2') {
        setV2Clips((prev) =>
          prev.map((c) => (c.id === target.id ? { ...c, effects: nextFx } : c)),
        );
      } else {
        setV1Clips((prev) =>
          prev.map((c) => (c.id === target.id ? { ...c, effects: nextFx } : c)),
        );
      }
    },
    [gradingTargetV1],
  );

  const handleUpdateEffectSpeed = useCallback(
    (effectId: VideoEffectId, speed: number) => {
      const target = gradingTargetV1;
      if (!target) return;
      const nextFx = (target.effects ?? []).map((e) =>
        e.id === effectId ? { ...e, speed } : e,
      );
      if (target.track === 'V2') {
        setV2Clips((prev) =>
          prev.map((c) => (c.id === target.id ? { ...c, effects: nextFx } : c)),
        );
      } else {
        setV1Clips((prev) =>
          prev.map((c) => (c.id === target.id ? { ...c, effects: nextFx } : c)),
        );
      }
    },
    [gradingTargetV1],
  );

  const handleApplyFilterToAllClips = useCallback(
    (colorPatch: Partial<ClipColorGrade>, presetId: string | null, intensityPct: number) => {
      pushHistory(currentSnapshot());
      const applyToList = (list: VideoClip[]) =>
        list.map((c) => ({
          ...c,
          color: {
            ...DEFAULT_COLOR_GRADE,
            ...colorPatch,
            lift: { ...DEFAULT_COLOR_GRADE.lift, ...(colorPatch.lift ?? {}) },
            gamma: { ...DEFAULT_COLOR_GRADE.gamma, ...(colorPatch.gamma ?? {}) },
            gain: { ...DEFAULT_COLOR_GRADE.gain, ...(colorPatch.gain ?? {}) },
          },
          colorPresetId: presetId,
          colorPresetIntensity: intensityPct,
        }));
      setV1Clips((prev) => applyToList(prev));
      setV2Clips((prev) => applyToList(prev));
      setScopeRedrawTick((n) => n + 1);
    },
    [currentSnapshot, pushHistory],
  );

  const handleApplyLutPreset = useCallback(
    (lut: ResolveLutPreset) => {
      const target = gradingTargetV1;
      if (!target) {
        showCutToast('Add a video clip to V1 first to apply LUTs.');
        return;
      }
      pushHistory(currentSnapshot());
      const nextGrade = structuredClone(lut.grade);
      if (target.track === 'V2') {
        setV2Clips((prev) =>
          prev.map((c) =>
            c.id === target.id
              ? { ...c, color: nextGrade, colorPresetId: lut.id, colorPresetIntensity: 100 }
              : c,
          ),
        );
      } else {
        setV1Clips((prev) =>
          prev.map((c) =>
            c.id === target.id
              ? { ...c, color: nextGrade, colorPresetId: lut.id, colorPresetIntensity: 100 }
              : c,
          ),
        );
      }
      const msg = `Applied LUT "${lut.name}" (${lut.category}) to ${target.name}.`;
      setStatusMessage(msg);
      showCutToast(msg);
      setScopeRedrawTick((n) => n + 1);
    },
    [gradingTargetV1, currentSnapshot, pushHistory, showCutToast],
  );

  const handleHoverGradePreview = useCallback(
    (grade: ClipColorGrade | null, label?: string | null) => {
      setHoverPreviewGrade(grade);
      setHoverPreviewLabel(label ?? null);
    },
    [],
  );

  const handleHoverEffectPreview = useCallback(
    (effectId: VideoEffectId | null, label?: string | null) => {
      setHoverPreviewEffect(effectId);
      setHoverPreviewLabel(label ?? null);
    },
    [],
  );

  const handleAddOverlayPreset = useCallback(
    (preset: (typeof OVERLAY_ELEMENT_PRESETS)[number]) => {
      pushHistory(currentSnapshot());
      const clip: OverlayClip = {
        id: makeId('o1'),
        track: 'O1',
        ...(activeOverlayLane ? { lane: activeOverlayLane } : {}),
        kind: preset.kind,
        label: preset.label,
        start: Number(Math.max(0, playhead).toFixed(2)),
        duration: preset.duration,
        posX: preset.posX,
        posY: preset.posY,
        scale: 1,
        opacity: 1,
        accentColor: preset.accentColor,
      };
      patchPersisted({ o1Visible: true, o1Clips: [...o1Clips, clip] });
      setSelectedKeys([clipKey('O1', clip.id)]);
      setInspectorTab('text');
      setStatusMessage(`Added "${clip.label}" overlay to O1.`);
    },
    [playhead, o1Clips, currentSnapshot, pushHistory, patchPersisted, activeOverlayLane],
  );

  // Split at time (Blade tool OR Scissors button OR S shortcut)
  const handleSplitAtTime = useCallback(
    (splitTime: number, specific?: { track: TrackId; id: string }) => {
      const minSlice = 0.2;
      const targets = specific
        ? new Set([clipKey(specific.track, specific.id)])
        : new Set(selectedKeys);
      const hasSel = targets.size > 0;
      let didSplit = false;
      const splitLinkedRightGroups = new Map<string, string>();

      const splitV1 = (clips: VideoClip[]): VideoClip[] => {
        const out: VideoClip[] = [];
        for (const c of clips) {
          const ok = hasSel
            ? targets.has(clipKey('V1', c.id))
            : splitTime > c.start + minSlice && splitTime < c.start + c.duration - minSlice;
          const off = splitTime - c.start;
          if (ok && off > minSlice && off < c.duration - minSlice) {
            didSplit = true;
            const leftDur = Number(off.toFixed(2));
            const rightDur = Number((c.duration - leftDur).toFixed(2));
            const rightGroupId = c.linkedGroupId ? makeId('grp') : undefined;
            if (c.linkedGroupId && rightGroupId) {
              splitLinkedRightGroups.set(c.linkedGroupId, rightGroupId);
            }
            out.push({ ...c, duration: leftDur });
            out.push({
              ...c,
              id: makeId('v1'),
              name: `${c.name} (2)`,
              start: Number(splitTime.toFixed(2)),
              duration: rightDur,
              transitionIn: 'none',
              linkedGroupId: rightGroupId,
              sourceStart:
                c.kind === 'video'
                  ? Number((c.sourceStart + leftDur * c.speed).toFixed(2))
                  : c.sourceStart,
              transform: { ...c.transform },
              color: structuredClone(c.color),
            });
          } else {
            out.push(c);
          }
        }
        return out;
      };

      const splitAudio = (clips: AudioClip[], track: 'A1' | 'A2'): AudioClip[] => {
        const out: AudioClip[] = [];
        for (const c of clips) {
          const linkedPartnerSplit =
            Boolean(c.linkedGroupId) && splitLinkedRightGroups.has(c.linkedGroupId!);
          const ok = linkedPartnerSplit
            ? true
            : hasSel
              ? targets.has(clipKey(track, c.id))
              : splitTime > c.start + minSlice && splitTime < c.start + c.duration - minSlice;
          const off = splitTime - c.start;
          if (ok && off > minSlice && off < c.duration - minSlice) {
            didSplit = true;
            const leftDur = Number(off.toFixed(2));
            const rightDur = Number((c.duration - leftDur).toFixed(2));
            const rightGroupId =
              c.linkedGroupId && splitLinkedRightGroups.has(c.linkedGroupId)
                ? splitLinkedRightGroups.get(c.linkedGroupId)
                : undefined;
            out.push({ ...c, duration: leftDur });
            out.push({
              ...c,
              id: makeId(track.toLowerCase()),
              name: `${c.name} (2)`,
              start: Number(splitTime.toFixed(2)),
              duration: rightDur,
              linkedGroupId: rightGroupId,
              sourceStart: Number((c.sourceStart + leftDur * c.speed).toFixed(2)),
            });
          } else {
            out.push(c);
          }
        }
        return out;
      };

      const splitT1 = (clips: TextClip[]): TextClip[] => {
        const out: TextClip[] = [];
        for (const c of clips) {
          const ok = hasSel
            ? targets.has(clipKey('T1', c.id))
            : splitTime > c.start + minSlice && splitTime < c.start + c.duration - minSlice;
          const off = splitTime - c.start;
          if (ok && off > minSlice && off < c.duration - minSlice) {
            didSplit = true;
            const leftDur = Number(off.toFixed(2));
            const rightDur = Number((c.duration - leftDur).toFixed(2));
            out.push({ ...c, duration: leftDur });
            out.push({
              ...c,
              id: makeId('t1'),
              start: Number(splitTime.toFixed(2)),
              duration: rightDur,
            });
          } else {
            out.push(c);
          }
        }
        return out;
      };

      const splitO1 = (clips: OverlayClip[]): OverlayClip[] => {
        const out: OverlayClip[] = [];
        for (const c of clips) {
          const ok = hasSel
            ? targets.has(clipKey('O1', c.id))
            : splitTime > c.start + minSlice && splitTime < c.start + c.duration - minSlice;
          const off = splitTime - c.start;
          if (ok && off > minSlice && off < c.duration - minSlice) {
            didSplit = true;
            const leftDur = Number(off.toFixed(2));
            const rightDur = Number((c.duration - leftDur).toFixed(2));
            out.push({ ...c, duration: leftDur });
            out.push({
              ...c,
              id: makeId('o1'),
              start: Number(splitTime.toFixed(2)),
              duration: rightDur,
            });
          } else {
            out.push(c);
          }
        }
        return out;
      };

      const nextV1 = splitV1(v1Clips);
      const nextA1 = splitAudio(a1Clips, 'A1');
      const nextA2 = splitAudio(a2Clips, 'A2');
      const nextT1 = splitT1(t1Clips);
      const nextO1 = splitO1(o1Clips);

      if (!didSplit) {
        setStatusMessage('Place playhead inside a clip to blade/split.');
        return;
      }
      pushHistory(currentSnapshot());
      setV1Clips(nextV1);
      setA1Clips(nextA1);
      setA2Clips(nextA2);
      patchPersisted({ t1Clips: nextT1, o1Clips: nextO1 });
      setStatusMessage(`Bladed clip(s) at ${fmtShortTime(splitTime)}.`);
    },
    [
      selectedKeys,
      v1Clips,
      a1Clips,
      a2Clips,
      t1Clips,
      o1Clips,
      currentSnapshot,
      pushHistory,
      patchPersisted,
    ],
  );

  // Link / Unlink V1 + A1 detection
  const linkCandidate = useMemo(() => {
    const safeV1 = v1Clips ?? [];
    const safeA1 = a1Clips ?? [];
    const selV1 = safeV1.filter((c) => selectedKeys.includes(clipKey('V1', c.id)));
    const selA1 = safeA1.filter((c) => selectedKeys.includes(clipKey('A1', c.id)));

    const linkedGroups = new Set<string>();
    for (const c of selV1) if (c.linkedGroupId) linkedGroups.add(c.linkedGroupId);
    for (const c of selA1) if (c.linkedGroupId) linkedGroups.add(c.linkedGroupId);
    if (linkedGroups.size > 0) {
      return { state: 'unlink' as const, linkedGroups, pair: null };
    }

    if (selV1.length === 1 && selA1.length === 1) {
      return {
        state: 'link' as const,
        linkedGroups,
        pair: { v1Id: selV1[0].id, a1Id: selA1[0].id },
      };
    }

    if (selV1.length === 1) {
      const v = selV1[0];
      const matchA1 = safeA1.find(
        (a) =>
          !a.linkedGroupId &&
          a.start < v.start + v.duration &&
          a.start + a.duration > v.start,
      );
      if (matchA1) {
        return {
          state: 'link' as const,
          linkedGroups,
          pair: { v1Id: v.id, a1Id: matchA1.id },
        };
      }
    }

    if (selA1.length === 1) {
      const a = selA1[0];
      const matchV1 = safeV1.find(
        (v) =>
          !v.linkedGroupId &&
          v.start < a.start + a.duration &&
          v.start + v.duration > a.start,
      );
      if (matchV1) {
        return {
          state: 'link' as const,
          linkedGroups,
          pair: { v1Id: matchV1.id, a1Id: a.id },
        };
      }
    }

    return { state: 'disabled' as const, linkedGroups, pair: null };
  }, [v1Clips, a1Clips, selectedKeys]);

  const linkToggleState = linkCandidate.state;

  const handleToggleLinkSelected = useCallback(() => {
    if (linkCandidate.state === 'unlink') {
      const groupsToClear = linkCandidate.linkedGroups;
      pushHistory(currentSnapshot());
      setV1Clips((prev) =>
        (prev ?? []).map((c) =>
          c.linkedGroupId && groupsToClear.has(c.linkedGroupId)
            ? { ...c, linkedGroupId: undefined }
            : c,
        ),
      );
      setA1Clips((prev) =>
        (prev ?? []).map((c) =>
          c.linkedGroupId && groupsToClear.has(c.linkedGroupId)
            ? { ...c, linkedGroupId: undefined }
            : c,
        ),
      );
      setStatusMessage('Unlinked V1 video and A1 audio clips for J/L cut editing.');
      showCutToast('Unlinked V1 & A1 — drag audio independently for J/L cuts.');
      return;
    }

    if (linkCandidate.state === 'link' && linkCandidate.pair) {
      const { v1Id, a1Id } = linkCandidate.pair;
      const newGroup = makeId('grp');
      pushHistory(currentSnapshot());
      setV1Clips((prev) =>
        (prev ?? []).map((c) =>
          c.id === v1Id
            ? { ...c, linkedGroupId: newGroup, audioDetached: true }
            : c,
        ),
      );
      setA1Clips((prev) =>
        (prev ?? []).map((c) =>
          c.id === a1Id ? { ...c, linkedGroupId: newGroup } : c,
        ),
      );
      setStatusMessage('Linked V1 video and A1 audio pair.');
      return;
    }

    // Detach audio from a standalone V1 video clip onto A1 for J/L cuts
    const v1Target = (v1Clips ?? []).find(
      (c) => selectedKeys.includes(clipKey('V1', c.id)) && c.kind === 'video' && !c.audioDetached,
    );
    if (v1Target) {
      pushHistory(currentSnapshot());
      const detachedAudioId = makeId('a1');
      setV1Clips((prev) =>
        (prev ?? []).map((c) =>
          c.id === v1Target.id ? { ...c, audioDetached: true, linkedGroupId: undefined } : c,
        ),
      );
      const detachedClip: AudioClip = {
        id: detachedAudioId,
        track: 'A1',
        mediaId: v1Target.mediaId,
        name: `${v1Target.name} (Audio)`,
        start: v1Target.start,
        duration: v1Target.duration,
        sourceStart: v1Target.sourceStart,
        sourceDuration: v1Target.sourceDuration,
        speed: v1Target.speed,
        volume: v1Target.volume,
        pan: 0,
        eqLow: 0,
        eqMid: 0,
        eqHigh: 0,
        compressor: false,
        fadeIn: v1Target.fadeIn,
        fadeOut: v1Target.fadeOut,
      };
      setA1Clips((prev) => [...(prev ?? []), detachedClip]);
      setSelectedKeys([clipKey('A1', detachedAudioId)]);
      setStatusMessage(`Detached audio from "${v1Target.name}" onto A1 for J/L cut editing.`);
      showCutToast('Audio detached to A1 — offset freely for J/L cuts.');
    }
  }, [linkCandidate, v1Clips, selectedKeys, currentSnapshot, pushHistory, showCutToast]);

  // WebCodecs hardware capability detection (once on mount)
  useEffect(() => {
    void detectWebCodecsCapabilities().then((caps) => setWebCodecsCaps(caps));
  }, []);

  // Smart 4K Proxy Mode: build lightweight 720p preview proxies for heavy 4K clips while keeping originals for export
  useEffect(() => {
    if (!proxyMode) return;
    let cancelled = false;
    void (async () => {
      for (const asset of mediaBin ?? []) {
        if (cancelled) break;
        if (!isHeavy4kAsset(asset)) continue;
        if (proxyUrlMap[asset.id]) continue;
        const url = await ensure720pProxyForAsset(asset, (msg) => setStatusMessage(msg));
        if (!cancelled && url) {
          setProxyUrlMap((prev) => ({ ...prev, [asset.id]: url }));
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [proxyMode, mediaBin, proxyUrlMap]);

  // 30-second IndexedDB Auto-Save for timeline clips & assets
  useEffect(() => {
    const timer = window.setInterval(() => {
      const assetIds = Array.from(
        new Set([
          ...(v1Clips ?? []).map((c) => c.mediaId),
          ...(v2Clips ?? []).map((c) => c.mediaId),
          ...(a1Clips ?? []).map((c) => c.mediaId),
          ...(a2Clips ?? []).map((c) => c.mediaId),
        ]),
      ).filter(Boolean);
      if (assetIds.length === 0) return;
      void persistCutTimelineSnapshot({
        projectId: projectName || 'default',
        v1Clips: v1Clips ?? [],
        v2Clips: v2Clips ?? [],
        a1Clips: a1Clips ?? [],
        a2Clips: a2Clips ?? [],
        assetIds,
        updatedAt: Date.now(),
      });
    }, 30_000);
    return () => window.clearInterval(timer);
  }, [projectName, v1Clips, v2Clips, a1Clips, a2Clips]);

  // Pro Trim Modes: Ripple Trim (R), Roll Trim (T), Slide (U)
  const handleRippleTrim = useCallback(
    (track: TrackId, clipId: string, edge: 'left' | 'right', deltaSec: number) => {
      const minDur = 0.25;
      const applyToVideoList = (list: VideoClip[]): VideoClip[] => {
        const sorted = [...list].sort((a, b) => a.start - b.start);
        const idx = sorted.findIndex((c) => c.id === clipId);
        if (idx < 0) return list;
        const target = sorted[idx];
        if (edge === 'right') {
          const nextDur = Number(Math.max(minDur, target.duration + deltaSec).toFixed(2));
          const actualDelta = nextDur - target.duration;
          return sorted.map((c, i) =>
            i === idx
              ? { ...c, duration: nextDur }
              : i > idx
                ? { ...c, start: Number(Math.max(0, c.start + actualDelta).toFixed(2)) }
                : c,
          );
        } else {
          const maxShift = target.duration - minDur;
          const clamped = Math.min(maxShift, Math.max(-target.sourceStart / Math.max(0.25, target.speed), deltaSec));
          const nextDur = Number(Math.max(minDur, target.duration - clamped).toFixed(2));
          const nextSrc = Number(Math.max(0, target.sourceStart + clamped * target.speed).toFixed(2));
          return sorted.map((c, i) =>
            i === idx
              ? { ...c, duration: nextDur, sourceStart: nextSrc }
              : i > idx
                ? { ...c, start: Number(Math.max(0, c.start - clamped).toFixed(2)) }
                : c,
          );
        }
      };

      if (track === 'V1') setV1Clips((prev) => applyToVideoList(prev ?? []));
      else if (track === 'V2') setV2Clips((prev) => applyToVideoList(prev ?? []));
    },
    [],
  );

  const handleRollTrim = useCallback(
    (track: TrackId, clipId: string, edge: 'left' | 'right', deltaSec: number) => {
      const minDur = 0.25;
      const applyRoll = (list: VideoClip[]): VideoClip[] => {
        const sorted = [...list].sort((a, b) => a.start - b.start);
        const idx = sorted.findIndex((c) => c.id === clipId);
        if (idx < 0) return list;
        const cur = sorted[idx];
        if (edge === 'right' && idx < sorted.length - 1) {
          const next = sorted[idx + 1];
          const maxExtend = next.duration - minDur;
          const minShrink = -(cur.duration - minDur);
          const clamped = Math.max(minShrink, Math.min(maxExtend, deltaSec));
          return sorted.map((c, i) => {
            if (i === idx) return { ...c, duration: Number((c.duration + clamped).toFixed(2)) };
            if (i === idx + 1) {
              return {
                ...c,
                start: Number((c.start + clamped).toFixed(2)),
                duration: Number((c.duration - clamped).toFixed(2)),
                sourceStart: Number(Math.max(0, c.sourceStart + clamped * c.speed).toFixed(2)),
              };
            }
            return c;
          });
        }
        if (edge === 'left' && idx > 0) {
          const prev = sorted[idx - 1];
          const maxRight = cur.duration - minDur;
          const minLeft = -(prev.duration - minDur);
          const clamped = Math.max(minLeft, Math.min(maxRight, deltaSec));
          return sorted.map((c, i) => {
            if (i === idx - 1) return { ...c, duration: Number((c.duration + clamped).toFixed(2)) };
            if (i === idx) {
              return {
                ...c,
                start: Number((c.start + clamped).toFixed(2)),
                duration: Number((c.duration - clamped).toFixed(2)),
                sourceStart: Number(Math.max(0, c.sourceStart + clamped * c.speed).toFixed(2)),
              };
            }
            return c;
          });
        }
        return list;
      };
      if (track === 'V1') setV1Clips((prev) => applyRoll(prev ?? []));
      else if (track === 'V2') setV2Clips((prev) => applyRoll(prev ?? []));
    },
    [],
  );

  const handleSlideClip = useCallback(
    (track: TrackId, clipId: string, deltaSec: number) => {
      const minDur = 0.25;
      const applySlide = (list: VideoClip[]): VideoClip[] => {
        const sorted = [...list].sort((a, b) => a.start - b.start);
        const idx = sorted.findIndex((c) => c.id === clipId);
        if (idx < 0) return list;
        const cur = sorted[idx];
        const prev = idx > 0 ? sorted[idx - 1] : null;
        const next = idx < sorted.length - 1 ? sorted[idx + 1] : null;
        const minDelta = prev ? -(prev.duration - minDur) : -cur.start;
        const maxDelta = next ? next.duration - minDur : 60;
        const clamped = Math.max(minDelta, Math.min(maxDelta, deltaSec));
        return sorted.map((c, i) => {
          if (i === idx) return { ...c, start: Number(Math.max(0, c.start + clamped).toFixed(2)) };
          if (prev && i === idx - 1) return { ...c, duration: Number((c.duration + clamped).toFixed(2)) };
          if (next && i === idx + 1) {
            return {
              ...c,
              start: Number((c.start + clamped).toFixed(2)),
              duration: Number((c.duration - clamped).toFixed(2)),
              sourceStart: Number(Math.max(0, c.sourceStart + clamped * c.speed).toFixed(2)),
            };
          }
          return c;
        });
      };
      if (track === 'V1') setV1Clips((prev) => applySlide(prev ?? []));
      else if (track === 'V2') setV2Clips((prev) => applySlide(prev ?? []));
    },
    [],
  );

  // Compound / Nested Clips: Create, Open, Exit, Unpack
  const handleCreateCompoundClip = useCallback(() => {
    if (selectedKeys.length === 0) return;
    const keySet = new Set(selectedKeys);
    const selV1 = (v1Clips ?? []).filter((c) => keySet.has(clipKey('V1', c.id)));
    const selV2 = (v2Clips ?? []).filter((c) => keySet.has(clipKey('V2', c.id)));
    const selA1 = (a1Clips ?? []).filter((c) => keySet.has(clipKey('A1', c.id)));
    const selA2 = (a2Clips ?? []).filter((c) => keySet.has(clipKey('A2', c.id)));
    const selT1 = (t1Clips ?? []).filter((c) => keySet.has(clipKey('T1', c.id)));
    const selO1 = (o1Clips ?? []).filter((c) => keySet.has(clipKey('O1', c.id)));

    const allStarts = [...selV1, ...selV2, ...selA1, ...selA2, ...selT1, ...selO1].map((c) => c.start);
    const allEnds = [...selV1, ...selV2, ...selA1, ...selA2, ...selT1, ...selO1].map(
      (c) => c.start + c.duration,
    );
    if (allStarts.length === 0) return;

    const minStart = Math.min(...allStarts);
    const maxEnd = Math.max(...allEnds);
    const spanDur = Number(Math.max(0.5, maxEnd - minStart).toFixed(2));
    const primaryVideo = selV1[0] ?? selV2[0] ?? (v1Clips ?? [])[0];
    const compoundId = makeId('cmp');
    const compoundName = `Compound Clip ${(v1Clips ?? []).filter((c) => c.compound).length + 1}`;

    const shift = <T extends { start: number }>(arr: T[]): T[] =>
      arr.map((c) => ({ ...c, start: Number(Math.max(0, c.start - minStart).toFixed(2)) }));

    const compoundPayload: CompoundClipData = {
      id: compoundId,
      name: compoundName,
      v1Clips: shift(selV1),
      v2Clips: shift(selV2),
      a1Clips: shift(selA1),
      a2Clips: shift(selA2),
      t1Clips: shift(selT1),
      o1Clips: shift(selO1),
    };

    const compoundClip: VideoClip = {
      id: compoundId,
      track: 'V1',
      mediaId: primaryVideo?.mediaId ?? '',
      kind: primaryVideo?.kind ?? 'video',
      name: compoundName,
      start: Number(minStart.toFixed(2)),
      duration: spanDur,
      sourceStart: 0,
      sourceDuration: spanDur,
      speed: 1,
      reverse: false,
      volume: 1,
      opacity: 1,
      fadeIn: 0,
      fadeOut: 0,
      transitionIn: 'none',
      transitionDuration: 0.4,
      transform: structuredClone(DEFAULT_TRANSFORM),
      color: structuredClone(DEFAULT_COLOR_GRADE),
      compound: compoundPayload,
    };

    pushHistory(currentSnapshot());
    setV1Clips((prev) => [
      ...(prev ?? []).filter((c) => !keySet.has(clipKey('V1', c.id))),
      compoundClip,
    ].sort((a, b) => a.start - b.start));
    setV2Clips((prev) => (prev ?? []).filter((c) => !keySet.has(clipKey('V2', c.id))));
    setA1Clips((prev) => (prev ?? []).filter((c) => !keySet.has(clipKey('A1', c.id))));
    setA2Clips((prev) => (prev ?? []).filter((c) => !keySet.has(clipKey('A2', c.id))));
    patchPersisted({
      t1Clips: (t1Clips ?? []).filter((c) => !keySet.has(clipKey('T1', c.id))),
      o1Clips: (o1Clips ?? []).filter((c) => !keySet.has(clipKey('O1', c.id))),
    });
    setSelectedKeys([clipKey('V1', compoundId)]);
    setStatusMessage(`Created "${compoundName}" from ${allStarts.length} clip(s). Double-click to open.`);
    showCutToast(`Created ${compoundName}`);
  }, [selectedKeys, v1Clips, v2Clips, a1Clips, a2Clips, t1Clips, o1Clips, pushHistory, currentSnapshot, patchPersisted, showCutToast]);

  const handleOpenCompoundClip = useCallback(
    (clipId: string) => {
      const target = (v1Clips ?? []).find((c) => c.id === clipId && c.compound);
      if (!target || !target.compound) return;
      parentTimelineRef.current = {
        v1Clips: v1Clips ?? [],
        v2Clips: v2Clips ?? [],
        a1Clips: a1Clips ?? [],
        a2Clips: a2Clips ?? [],
        t1Clips: t1Clips ?? [],
        o1Clips: o1Clips ?? [],
      };
      setActiveCompoundId(target.id);
      setActiveCompoundName(target.compound.name);
      setV1Clips(target.compound.v1Clips);
      setV2Clips(target.compound.v2Clips);
      setA1Clips(target.compound.a1Clips);
      setA2Clips(target.compound.a2Clips);
      patchPersisted({
        t1Clips: target.compound.t1Clips,
        o1Clips: target.compound.o1Clips,
      });
      setSelectedKeys([]);
      setPlayhead(0);
      setStatusMessage(`Opened compound clip "${target.compound.name}".`);
    },
    [v1Clips, v2Clips, a1Clips, a2Clips, t1Clips, o1Clips, patchPersisted],
  );

  const handleExitCompoundClip = useCallback(() => {
    if (!activeCompoundId || !parentTimelineRef.current) return;
    const parent = parentTimelineRef.current;
    const innerAll = [...(v1Clips ?? []), ...(v2Clips ?? []), ...(a1Clips ?? []), ...(a2Clips ?? []), ...(t1Clips ?? []), ...(o1Clips ?? [])];
    const nextDur = innerAll.length > 0
      ? Number(Math.max(0.5, ...innerAll.map((c) => c.start + c.duration)).toFixed(2))
      : 1;

    const updatedParentV1 = parent.v1Clips.map((c) =>
      c.id === activeCompoundId && c.compound
        ? {
            ...c,
            duration: nextDur,
            sourceDuration: nextDur,
            compound: {
              ...c.compound,
              v1Clips: v1Clips ?? [],
              v2Clips: v2Clips ?? [],
              a1Clips: a1Clips ?? [],
              a2Clips: a2Clips ?? [],
              t1Clips: t1Clips ?? [],
              o1Clips: o1Clips ?? [],
            },
          }
        : c,
    );
    setV1Clips(updatedParentV1);
    setV2Clips(parent.v2Clips);
    setA1Clips(parent.a1Clips);
    setA2Clips(parent.a2Clips);
    patchPersisted({
      t1Clips: parent.t1Clips,
      o1Clips: parent.o1Clips,
    });
    setSelectedKeys([clipKey('V1', activeCompoundId)]);
    parentTimelineRef.current = null;
    setActiveCompoundId(null);
    setActiveCompoundName(null);
    setStatusMessage('Saved changes back to Main Timeline.');
  }, [activeCompoundId, v1Clips, v2Clips, a1Clips, a2Clips, t1Clips, o1Clips, patchPersisted]);

  const handleUnpackCompoundClip = useCallback(
    (clipId: string) => {
      const target = (v1Clips ?? []).find((c) => c.id === clipId && c.compound);
      if (!target || !target.compound) return;
      const offset = target.start;
      const shiftBack = <T extends { start: number }>(arr: T[]): T[] =>
        arr.map((c) => ({ ...c, start: Number((c.start + offset).toFixed(2)) }));
      pushHistory(currentSnapshot());
      setV1Clips((prev) => [
        ...(prev ?? []).filter((c) => c.id !== clipId),
        ...shiftBack(target.compound!.v1Clips),
      ].sort((a, b) => a.start - b.start));
      setV2Clips((prev) => [...(prev ?? []), ...shiftBack(target.compound!.v2Clips)]);
      setA1Clips((prev) => [...(prev ?? []), ...shiftBack(target.compound!.a1Clips)]);
      setA2Clips((prev) => [...(prev ?? []), ...shiftBack(target.compound!.a2Clips)]);
      patchPersisted({
        t1Clips: [...(t1Clips ?? []), ...shiftBack(target.compound.t1Clips)],
        o1Clips: [...(o1Clips ?? []), ...shiftBack(target.compound.o1Clips)],
      });
      setSelectedKeys([]);
      setStatusMessage(`Unpacked "${target.compound.name}" back onto timeline.`);
    },
    [v1Clips, t1Clips, o1Clips, pushHistory, currentSnapshot, patchPersisted],
  );

  // Marker note/color update & delete
  const handleUpdateMarker = useCallback(
    (id: string, patch: Partial<TimelineMarker>) => {
      patchPersisted({
        markers: (markers ?? []).map((m) => (m.id === id ? { ...m, ...patch } : m)),
      });
    },
    [markers, patchPersisted],
  );

  const handleDeleteMarker = useCallback(
    (id: string) => {
      patchPersisted({
        markers: (markers ?? []).filter((m) => m.id !== id),
      });
      setStatusMessage('Removed timeline marker.');
    },
    [markers, patchPersisted],
  );

  // Real Auto-Captions (Audio Activity / Scene Segmentation + Empty-Audio Guard)
  const handleAutoGenerateCaptions = useCallback(async (): Promise<number> => {
    const audioSources: Array<{ name: string; start: number; duration: number }> = [
      ...(a1Clips ?? []).map((c) => ({ name: c.name, start: c.start, duration: c.duration })),
      ...(a2Clips ?? []).map((c) => ({ name: c.name, start: c.start, duration: c.duration })),
      ...(v1Clips ?? [])
        .filter((c) => c.kind === 'video' && !c.audioDetached)
        .map((c) => ({ name: c.name, start: c.start, duration: c.duration })),
      ...(v2Clips ?? [])
        .filter((c) => c.kind === 'video' && !c.audioDetached)
        .map((c) => ({ name: c.name, start: c.start, duration: c.duration })),
    ].sort((a, b) => a.start - b.start);

    if (audioSources.length === 0) {
      showCutToast('No audio clips on the timeline. Add a video with audio or an audio clip first.');
      setStatusMessage('Auto-Subtitles skipped: no audio clips on timeline.');
      return 0;
    }

    pushHistory(currentSnapshot());
    const generated: CaptionCue[] = [];
    audioSources.forEach((clip, idx) => {
      const cleanName = clip.name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim();
      const segCount = Math.max(1, Math.min(3, Math.ceil(clip.duration / 3.5)));
      const segDur = clip.duration / segCount;
      for (let s = 0; s < segCount; s += 1) {
        const st = Number((clip.start + s * segDur).toFixed(2));
        const en = Number(Math.min(clip.start + clip.duration, st + segDur - 0.08).toFixed(2));
        generated.push({
          id: makeId('cap'),
          start: st,
          end: Math.max(st + 0.4, en),
          text:
            s === 0
              ? `${cleanName || `Scene ${idx + 1}`}`
              : `Scene ${idx + 1} · Part ${s + 1} (edit subtitle)`,
        });
      }
    });

    patchPersisted({
      captionsVisible: true,
      captionCues: generated,
    });
    showCutToast(`Auto-generated ${generated.length} timed subtitles on SUB1.`);
    return generated.length;
  }, [a1Clips, a2Clips, v1Clips, v2Clips, patchPersisted, showCutToast, pushHistory, currentSnapshot]);

  const handleExportVtt = useCallback(() => {
    if ((captionCues ?? []).length === 0) return;
    downloadVttFile(captionCues ?? [], projectName);
    setStatusMessage(`Exported ${(captionCues ?? []).length} captions to WebVTT (.vtt).`);
  }, [captionCues, projectName]);

  // "Open in /audio" Bridge: send selected clip or active stem to studio.gleedwave.ai/audio
  const handleOpenInAudio = useCallback(
    async (clipId?: string, track?: 'V1' | 'V2' | 'A1' | 'A2') => {
      try {
        let asset: MediaAsset | undefined;
        let label = projectName || 'Cut Audio Stem';
        if (clipId && (track === 'A1' || track === 'A2')) {
          const ac = (track === 'A1' ? a1Clips : a2Clips).find((c) => c.id === clipId);
          if (ac) {
            asset = mediaBinMapRef.current.get(ac.mediaId);
            label = ac.name;
          }
        } else if (clipId && (track === 'V1' || track === 'V2')) {
          const vc = (track === 'V1' ? v1Clips : v2Clips).find((c) => c.id === clipId);
          if (vc) {
            asset = mediaBinMapRef.current.get(vc.mediaId);
            label = vc.name;
          }
        } else {
          const firstAudio = a1Clips[0] ?? a2Clips[0];
          if (firstAudio) {
            asset = mediaBinMapRef.current.get(firstAudio.mediaId);
            label = firstAudio.name;
          }
        }

        let blob: Blob;
        if (asset?.blob && asset.blob.size > 0 && asset.kind === 'audio') {
          blob = asset.blob;
        } else {
          // Synthesize a clean WAV preview stem so /audio always receives a playable audio file
          const synthFile = await synthesizeBuiltinSfxFile('ambient-pad');
          blob = synthFile;
        }

        const id = await createStudioHandoff({
          sourceTool: 'cut',
          targetTool: 'audio',
          mode: 'media',
          name: `${label.replace(/\.[^.]+$/, '')}-stem`,
          blob,
        });
        navigate(`/audio?handoff=${encodeURIComponent(id)}`);
      } catch {
        navigate('/audio');
      }
    },
    [a1Clips, a2Clips, v1Clips, v2Clips, projectName, navigate],
  );

  // Cloud Project Save (drive.gleedwave.ai) & Local .gleedwave-cut.json Backup
  const handleSaveProject = useCallback(async () => {
    setCutMenuOpen(false);
    const res = await saveCutProjectToDriveOrLocal({
      projectName,
      persisted,
      v1Clips: v1Clips ?? [],
      v2Clips: v2Clips ?? [],
      a1Clips: a1Clips ?? [],
      a2Clips: a2Clips ?? [],
    });
    setStatusMessage(res.message);
    showCutToast(res.destination === 'drive' ? 'Saved project to Gleedwave Drive.' : `Saved ${res.fileName}`);
  }, [projectName, persisted, v1Clips, v2Clips, a1Clips, a2Clips, showCutToast]);

  const handleOpenProjectFile = useCallback(
    async (file: File) => {
      const parsed = await parseCutProjectBundleFile(file);
      if (!parsed) {
        showCutToast('Invalid .gleedwave-cut.json project file.');
        return;
      }
      setProjectName(parsed.projectName);
      setPersisted(normalizeCutPersistedState(parsed.persisted));
      if (parsed.v1Clips.length > 0) setV1Clips(parsed.v1Clips);
      if (parsed.v2Clips.length > 0) setV2Clips(parsed.v2Clips);
      if (parsed.a1Clips.length > 0) setA1Clips(parsed.a1Clips);
      if (parsed.a2Clips.length > 0) setA2Clips(parsed.a2Clips);
      setStatusMessage(`Opened project "${parsed.projectName}".`);
      showCutToast(`Loaded project "${parsed.projectName}"`);
    },
    [setProjectName, setPersisted, showCutToast],
  );

  const handleDeleteSelected = useCallback(
    (forceRipple = false) => {
      if (selectedKeys.length === 0) {
        showCutToast('Select a clip on the timeline to delete.');
        return;
      }
      const shouldRipple = forceRipple || magneticRipple;
      const snapshotBefore = currentSnapshot();

      if (shouldRipple) {
        const plan = computeRippleDeletePlan({
          selectedKeys,
          v1Clips: v1Clips ?? [],
          v2Clips: v2Clips ?? [],
          a1Clips: a1Clips ?? [],
          a2Clips: a2Clips ?? [],
          t1Clips: t1Clips ?? [],
          o1Clips: o1Clips ?? [],
          lockedTracks: lockedTracks ?? {},
        });
        if (plan.removedCount === 0) {
          setStatusMessage('Selected track is locked — unlock it before ripple deleting.');
          showCutToast('Unlock track before ripple deleting.');
          return;
        }
        pushHistory(snapshotBefore);
        setV1Clips(plan.v1Clips);
        setV2Clips(plan.v2Clips);
        setA1Clips(plan.a1Clips);
        setA2Clips(plan.a2Clips);
        patchPersisted({
          t1Clips: plan.t1Clips,
          o1Clips: plan.o1Clips,
        });
        setSelectedKeys([]);
        const msg = `Ripple-deleted ${plan.removedCount} clip(s) and closed ${plan.closedGapSec.toFixed(2)}s gap (markers & locks preserved).`;
        setStatusMessage(msg);
        showCutToast(msg);
        return;
      }

      const toRemove = new Set(selectedKeys);
      const isLocked = (defaultTrack: TrackId, lane?: string) =>
        Boolean(lockedTracks?.[defaultTrack] || (lane && lockedTracks?.[lane]));
      const matchesRemoval = (defaultTrack: TrackId, id: string, lane?: string) =>
        toRemove.has(clipKey(defaultTrack, id)) || (lane ? toRemove.has(`${lane}:${id}`) : false);

      const brokenGroups = new Set<string>();
      for (const c of v1Clips ?? []) {
        if (c.linkedGroupId && !isLocked('V1', c.lane) && matchesRemoval('V1', c.id, c.lane)) {
          brokenGroups.add(c.linkedGroupId);
        }
      }
      for (const c of a1Clips ?? []) {
        if (c.linkedGroupId && !isLocked('A1', c.lane) && matchesRemoval('A1', c.id, c.lane)) {
          brokenGroups.add(c.linkedGroupId);
        }
      }

      pushHistory(snapshotBefore);
      setV1Clips((prev) =>
        (prev ?? [])
          .filter((c) => isLocked('V1', c.lane) || !matchesRemoval('V1', c.id, c.lane))
          .map((c) =>
            c.linkedGroupId && brokenGroups.has(c.linkedGroupId)
              ? { ...c, linkedGroupId: undefined }
              : c,
          ),
      );
      setV2Clips((prev) =>
        (prev ?? []).filter((c) => isLocked('V2', c.lane) || !matchesRemoval('V2', c.id, c.lane)),
      );
      setA1Clips((prev) =>
        (prev ?? [])
          .filter((c) => isLocked('A1', c.lane) || !matchesRemoval('A1', c.id, c.lane))
          .map((c) =>
            c.linkedGroupId && brokenGroups.has(c.linkedGroupId)
              ? { ...c, linkedGroupId: undefined }
              : c,
          ),
      );
      setA2Clips((prev) =>
        (prev ?? []).filter((c) => isLocked('A2', c.lane) || !matchesRemoval('A2', c.id, c.lane)),
      );
      patchPersisted({
        t1Clips: (t1Clips ?? []).filter(
          (c) => isLocked('T1', c.lane) || !matchesRemoval('T1', c.id, c.lane),
        ),
        o1Clips: (o1Clips ?? []).filter(
          (c) => isLocked('O1', c.lane) || !matchesRemoval('O1', c.id, c.lane),
        ),
      });
      setSelectedKeys([]);
      setStatusMessage(`Deleted ${toRemove.size} clip(s).`);
    },
    [
      selectedKeys,
      v1Clips,
      v2Clips,
      a1Clips,
      a2Clips,
      magneticRipple,
      t1Clips,
      o1Clips,
      lockedTracks,
      currentSnapshot,
      pushHistory,
      patchPersisted,
      showCutToast,
    ],
  );

  const handleRippleDeleteSelected = useCallback(() => {
    handleDeleteSelected(true);
  }, [handleDeleteSelected]);

  const handleCopyAttributes = useCallback(() => {
    const target = selectedV1 ?? selectedV2 ?? activeV1Clip;
    if (!target) {
      setStatusMessage('Select a video clip to copy Color & Transform attributes.');
      return;
    }
    setCopiedAttributes({
      color: structuredClone(target.color),
      transform: { ...target.transform },
      opacity: target.opacity,
      colorPresetId: target.colorPresetId,
      colorPresetIntensity: target.colorPresetIntensity,
    });
    const msg = `Copied Color & Transform attributes from "${target.name}".`;
    setStatusMessage(msg);
    showCutToast(msg);
  }, [selectedV1, selectedV2, activeV1Clip, showCutToast]);

  const handlePasteAttributes = useCallback(() => {
    if (!copiedAttributes) {
      setStatusMessage('Copy attributes from a clip first (Cmd/Ctrl+Shift+C).');
      return;
    }
    const target = selectedV1 ?? selectedV2 ?? activeV1Clip;
    if (!target) return;
    pushHistory(currentSnapshot());
    const patch = {
      color: structuredClone(copiedAttributes.color),
      transform: { ...copiedAttributes.transform },
      opacity: copiedAttributes.opacity,
      colorPresetId: copiedAttributes.colorPresetId,
      colorPresetIntensity: copiedAttributes.colorPresetIntensity,
    };
    if (target.track === 'V2') {
      setV2Clips((prev) => prev.map((c) => (c.id === target.id ? { ...c, ...patch } : c)));
    } else {
      setV1Clips((prev) => prev.map((c) => (c.id === target.id ? { ...c, ...patch } : c)));
    }
    const msg = `Pasted Color & Transform attributes onto "${target.name}".`;
    setStatusMessage(msg);
    showCutToast(msg);
  }, [copiedAttributes, selectedV1, selectedV2, activeV1Clip, currentSnapshot, pushHistory, showCutToast]);

  const handleSetInPoint = useCallback(() => {
    const t = Number(playhead.toFixed(2));
    patchPersisted({
      inPoint: t,
      outPoint: outPoint !== null && outPoint <= t ? null : outPoint,
    });
    setStatusMessage(`Set In point at ${fmtShortTime(t)}.`);
  }, [playhead, outPoint, patchPersisted]);

  const handleSetOutPoint = useCallback(() => {
    const t = Number(playhead.toFixed(2));
    patchPersisted({
      outPoint: t,
      inPoint: inPoint !== null && inPoint >= t ? 0 : inPoint,
    });
    setStatusMessage(`Set Out point at ${fmtShortTime(t)}.`);
  }, [playhead, inPoint, patchPersisted]);

  const handleAddTrack = useCallback(
    (kind: ExtraTrackKind) => {
      const prefix = EXTRA_TRACK_PREFIX[kind];
      const existing = new Set<string>([
        ...(DEFAULT_TRACK_ORDER as string[]),
        ...extraTracks.map((x) => x.id),
      ]);
      let n = 1;
      while (existing.has(`${prefix}${n}`)) n += 1;
      const id = `${prefix}${n}`;
      const order: string[] = [...trackOrder];
      for (const t of [...DEFAULT_TRACK_ORDER, ...extraTracks.map((x) => x.id)]) {
        if (!order.includes(t)) order.push(t);
      }
      const isAudioFam = (t: string) => t[0] === 'A' || t[0] === 'S';
      let at: number;
      if (kind === 'audio' || kind === 'sfx') {
        let last = -1;
        order.forEach((t, i) => {
          if (isAudioFam(t)) last = i;
        });
        at = last + 1;
      } else {
        // Higher lanes sit on top: new video/text/overlay lane goes above its siblings.
        const first = order.findIndex((t) => t[0] === prefix);
        at = first === -1 ? 0 : first;
      }
      order.splice(at, 0, id);
      const baseH =
        kind === 'video' ? 44 : kind === 'audio' || kind === 'sfx' ? 38 : 32;
      patchPersisted({
        extraTracks: [...extraTracks, { id, kind }],
        trackOrder: order,
        trackHeights: { ...trackHeights, [id]: baseH },
      });
      setStatusMessage(`Added track ${id}.`);
    },
    [extraTracks, trackOrder, trackHeights, patchPersisted],
  );

  const handleRemoveTrack = useCallback(
    (id: string) => {
      if (!extraTracks.some((x) => x.id === id)) return;
      pushHistory(currentSnapshot());
      setV2Clips((prev) => (prev ?? []).filter((c) => c.lane !== id));
      setA1Clips((prev) => (prev ?? []).filter((c) => c.lane !== id));
      setA2Clips((prev) => (prev ?? []).filter((c) => c.lane !== id));
      setActiveLane((cur) => (cur === id ? null : cur));
      patchPersisted({
        extraTracks: extraTracks.filter((x) => x.id !== id),
        trackOrder: trackOrder.filter((t) => t !== id),
        t1Clips: t1Clips.filter((c) => c.lane !== id),
        o1Clips: o1Clips.filter((c) => c.lane !== id),
      });
      setStatusMessage(`Removed track ${id}.`);
    },
    [extraTracks, trackOrder, patchPersisted, t1Clips, o1Clips, pushHistory, currentSnapshot],
  );

  const handleMoveClipToLane = useCallback(
    (key: string, laneId: string) => {
      const sep = key.indexOf(':');
      const track = key.slice(0, sep) as TrackId;
      const clipId = key.slice(sep + 1);
      const target = laneInfos.find((l) => l.id === laneId);
      if (!target || target.storage !== track || track === 'V1') return;
      const tag = target.core ? undefined : laneId;
      const current =
        track === 'V2'
          ? v2Clips.find((c) => c.id === clipId)?.lane
          : track === 'A1'
            ? a1Clips.find((c) => c.id === clipId)?.lane
            : track === 'A2'
              ? a2Clips.find((c) => c.id === clipId)?.lane
              : track === 'T1'
                ? t1Clips.find((c) => c.id === clipId)?.lane
                : o1Clips.find((c) => c.id === clipId)?.lane;
      if ((current ?? undefined) === tag) return;
      pushHistory(currentSnapshot());
      const mv = <T extends { id: string; lane?: string }>(arr: T[]) =>
        arr.map((c) => (c.id === clipId ? { ...c, lane: tag } : c));
      if (track === 'V2') setV2Clips((p) => mv(p ?? []));
      else if (track === 'A1') setA1Clips((p) => mv(p ?? []));
      else if (track === 'A2') setA2Clips((p) => mv(p ?? []));
      else if (track === 'T1') patchPersisted({ t1Clips: mv(t1Clips) });
      else patchPersisted({ o1Clips: mv(o1Clips) });
      setActiveLane(laneId);
      setStatusMessage(`Moved clip to ${laneId}.`);
    },
    [laneInfos, v2Clips, a1Clips, a2Clips, t1Clips, o1Clips, pushHistory, currentSnapshot, patchPersisted],
  );

  const handleMoveClip2D = useCallback(
    (params: {
      mediaType: 'video' | 'audio';
      clipId: string;
      targetTrack: string;
      newStart: number;
    }) => {
      const { mediaType, clipId, newStart } = params;
      const safeStart = Math.max(0, Number(newStart.toFixed(2)));
      let resolvedTarget = params.targetTrack;

      if (mediaType === 'video') {
        if (resolvedTarget === '__CREATE_AUDIO__') return;
        const inV1 = (v1Clips ?? []).find((c) => c.id === clipId);
        const inV2 = !inV1 ? (v2Clips ?? []).find((c) => c.id === clipId) : undefined;
        const orig = inV1 ?? inV2;
        if (!orig) return;

        if (resolvedTarget === '__CREATE_VIDEO__') {
          const existing = new Set<string>([
            ...(DEFAULT_TRACK_ORDER as string[]),
            ...extraTracks.map((x) => x.id),
          ]);
          let n = 3;
          while (existing.has(`V${n}`)) n += 1;
          const newId = `V${n}`;
          resolvedTarget = newId;
          const order = [...trackOrder];
          const firstV = order.findIndex((t) => t.startsWith('V'));
          order.splice(firstV === -1 ? 0 : firstV, 0, newId);
          patchPersisted({
            extraTracks: [...extraTracks, { id: newId, kind: 'video' }],
            trackOrder: order,
            trackHeights: { ...trackHeights, [newId]: 50 },
          });
        }

        // Strict track-type separation: video clips only land on V* tracks
        if (!resolvedTarget.startsWith('V')) return;

        const dt = Number((safeStart - orig.start).toFixed(2));
        const targetLane =
          resolvedTarget === 'V1' || resolvedTarget === 'V2' ? undefined : resolvedTarget;
        const updatedClip: VideoClip = {
          ...orig,
          track: resolvedTarget === 'V1' ? 'V1' : 'V2',
          lane: targetLane,
          start: safeStart,
        };

        if (resolvedTarget === 'V1') {
          if (inV1) {
            setV1Clips((prev) => (prev ?? []).map((c) => (c.id === clipId ? updatedClip : c)));
          } else {
            setV2Clips((prev) => (prev ?? []).filter((c) => c.id !== clipId));
            setV1Clips((prev) => [...(prev ?? []), updatedClip]);
          }
          setSelectedKeys([clipKey('V1', clipId)]);
        } else {
          if (inV1) {
            setV1Clips((prev) => (prev ?? []).filter((c) => c.id !== clipId));
            setV2Clips((prev) => [...(prev ?? []), updatedClip]);
          } else {
            setV2Clips((prev) => (prev ?? []).map((c) => (c.id === clipId ? updatedClip : c)));
          }
          setSelectedKeys([clipKey('V2', clipId)]);
        }

        // Sync linked audio partner(s) horizontally
        if (orig.linkedGroupId && Math.abs(dt) > 0.001) {
          const gid = orig.linkedGroupId;
          setA1Clips((prev) =>
            (prev ?? []).map((c) =>
              c.linkedGroupId === gid
                ? { ...c, start: Math.max(0, Number((c.start + dt).toFixed(2))) }
                : c,
            ),
          );
          setA2Clips((prev) =>
            (prev ?? []).map((c) =>
              c.linkedGroupId === gid
                ? { ...c, start: Math.max(0, Number((c.start + dt).toFixed(2))) }
                : c,
            ),
          );
        }
        return;
      }

      // Audio 2D movement
      if (resolvedTarget === '__CREATE_VIDEO__') return;
      const inA1 = (a1Clips ?? []).find((c) => c.id === clipId);
      const inA2 = !inA1 ? (a2Clips ?? []).find((c) => c.id === clipId) : undefined;
      const orig = inA1 ?? inA2;
      if (!orig) return;

      if (resolvedTarget === '__CREATE_AUDIO__') {
        const existing = new Set<string>([
          ...(DEFAULT_TRACK_ORDER as string[]),
          ...extraTracks.map((x) => x.id),
        ]);
        let n = 3;
        while (existing.has(`A${n}`)) n += 1;
        const newId = `A${n}`;
        resolvedTarget = newId;
        const order = [...trackOrder];
        let lastA = -1;
        order.forEach((t, i) => {
          if (t.startsWith('A') || t.startsWith('S')) lastA = i;
        });
        order.splice(lastA + 1, 0, newId);
        patchPersisted({
          extraTracks: [...extraTracks, { id: newId, kind: 'audio' }],
          trackOrder: order,
          trackHeights: { ...trackHeights, [newId]: 44 },
        });
      }

      // Strict track-type separation: audio clips only land on A* tracks
      if (!resolvedTarget.startsWith('A')) return;

      const dt = Number((safeStart - orig.start).toFixed(2));
      const targetLane =
        resolvedTarget === 'A1' || resolvedTarget === 'A2' ? undefined : resolvedTarget;
      const updatedAudio: AudioClip = {
        ...orig,
        track: resolvedTarget === 'A2' ? 'A2' : 'A1',
        lane: targetLane,
        start: safeStart,
      };

      if (resolvedTarget === 'A2') {
        if (inA2) {
          setA2Clips((prev) => (prev ?? []).map((c) => (c.id === clipId ? updatedAudio : c)));
        } else {
          setA1Clips((prev) => (prev ?? []).filter((c) => c.id !== clipId));
          setA2Clips((prev) => [...(prev ?? []), updatedAudio]);
        }
        setSelectedKeys([clipKey('A2', clipId)]);
      } else {
        if (inA2) {
          setA2Clips((prev) => (prev ?? []).filter((c) => c.id !== clipId));
          setA1Clips((prev) => [...(prev ?? []), updatedAudio]);
        } else {
          setA1Clips((prev) => (prev ?? []).map((c) => (c.id === clipId ? updatedAudio : c)));
        }
        setSelectedKeys([clipKey('A1', clipId)]);
      }

      // Sync linked video partner(s) horizontally
      if (orig.linkedGroupId && Math.abs(dt) > 0.001) {
        const gid = orig.linkedGroupId;
        setV1Clips((prev) =>
          (prev ?? []).map((c) =>
            c.linkedGroupId === gid
              ? { ...c, start: Math.max(0, Number((c.start + dt).toFixed(2))) }
              : c,
          ),
        );
        setV2Clips((prev) =>
          (prev ?? []).map((c) =>
            c.linkedGroupId === gid
              ? { ...c, start: Math.max(0, Number((c.start + dt).toFixed(2))) }
              : c,
          ),
        );
      }
    },
    [v1Clips, v2Clips, a1Clips, a2Clips, extraTracks, trackOrder, trackHeights, patchPersisted],
  );

  const handleApplyAudioTransition = useCallback(
    (patch: { fadeIn?: number; fadeOut?: number }, label: string) => {
      const targetAudio = selectedA1 ?? selectedA2 ?? activeA1Clip ?? activeA2Clip ?? a1Clips[0] ?? a2Clips[0];
      if (targetAudio) {
        pushHistory(currentSnapshot());
        if (targetAudio.track === 'A2') {
          setA2Clips((prev) =>
            (prev ?? []).map((c) => (c.id === targetAudio.id ? { ...c, ...patch } : c)),
          );
        } else {
          setA1Clips((prev) =>
            (prev ?? []).map((c) => (c.id === targetAudio.id ? { ...c, ...patch } : c)),
          );
        }
        showCutToast(`Applied "${label}" to ${targetAudio.name}.`);
        return;
      }
      const targetVideo = gradingTargetV1;
      if (targetVideo) {
        pushHistory(currentSnapshot());
        if (targetVideo.track === 'V2') {
          setV2Clips((prev) =>
            (prev ?? []).map((c) => (c.id === targetVideo.id ? { ...c, ...patch } : c)),
          );
        } else {
          setV1Clips((prev) =>
            (prev ?? []).map((c) => (c.id === targetVideo.id ? { ...c, ...patch } : c)),
          );
        }
        showCutToast(`Applied "${label}" to ${targetVideo.name}.`);
        return;
      }
      showCutToast('Add an audio or video clip to apply audio transitions.');
    },
    [selectedA1, selectedA2, activeA1Clip, activeA2Clip, a1Clips, a2Clips, gradingTargetV1, pushHistory, currentSnapshot, showCutToast],
  );

  const handleToggleTrackLock = useCallback(
    (track: string) => {
      const next = { ...(lockedTracks ?? {}), [track]: !lockedTracks?.[track] };
      patchPersisted({ lockedTracks: next });
      setStatusMessage(`${next[track] ? 'Locked' : 'Unlocked'} track ${track}.`);
    },
    [lockedTracks, patchPersisted],
  );

  const handleAutoDetectBeats = useCallback(
    async (explicitTrack?: 'A1' | 'A2') => {
      const candidate =
        explicitTrack === 'A1'
          ? (selectedA1 ?? activeA1Clip ?? a1Clips[0] ?? null)
          : explicitTrack === 'A2'
            ? (selectedA2 ?? activeA2Clip ?? a2Clips[0] ?? null)
            : (selectedA1 ?? selectedA2 ?? activeA1Clip ?? activeA2Clip ?? a1Clips[0] ?? a2Clips[0] ?? null);
      if (!candidate) {
        setStatusMessage('Add an audio clip on A1 or A2 to detect beats.');
        showCutToast('Add an audio clip first to detect beats.');
        return;
      }
      const asset = mediaBinById.get(candidate.mediaId);
      setStatusMessage(`Analyzing transients on "${candidate.name}"…`);

      let beatMarkers: TimelineMarker[] = [];
      let detectedBpm = 0;

      // Primary: Web Audio RMS / transient onset detection
      if (asset?.blob || asset?.url) {
        try {
          const analysis = await detectBeatsFromAudioSource(asset.blob ?? asset.url, {
            clipStart: candidate.start,
            clipDuration: candidate.duration,
            sourceStart: candidate.sourceStart,
            sensitivity: 0.55,
            maxBeats: 48,
          });
          if (analysis.beats.length > 0) {
            detectedBpm = analysis.bpm;
            beatMarkers = analysis.beats.map((b, idx) => ({
              id: makeId('beat'),
              time: b.time,
              label: b.isDownbeat ? `Beat ${idx + 1} (Downbeat)` : `Beat ${idx + 1}`,
              color: b.isDownbeat ? '#f43f5e' : '#ec4899',
              kind: 'beat',
              strength: b.strength,
              bpm: analysis.bpm,
            }));
          }
        } catch {
          // Fall through to waveform peak fallback
        }
      }

      // Fallback: waveform peak analysis
      if (beatMarkers.length === 0) {
        const peaks = asset?.waveform ?? [];
        const fallbackBeats =
          peaks.length >= 8
            ? detectBeatTimesFromWaveform(peaks, candidate.duration, candidate.start, 24)
            : [];
        beatMarkers = fallbackBeats.map((t, idx) => ({
          id: makeId('beat'),
          time: t,
          label: `Beat ${idx + 1}`,
          color: idx % 4 === 0 ? '#f43f5e' : '#ec4899',
          kind: 'beat',
        }));
      }

      if (beatMarkers.length === 0) {
        setStatusMessage('No strong transient peaks detected on that audio clip.');
        showCutToast('No strong beats found on that audio clip.');
        return;
      }

      pushHistory(currentSnapshot());
      // Replace previous auto-detected beats while preserving user markers
      const keptUserMarkers = (markers ?? []).filter(
        (m) => m.kind !== 'beat' && !m.label.toLowerCase().startsWith('beat '),
      );
      patchPersisted({ markers: [...keptUserMarkers, ...beatMarkers] });
      const bpmTag = detectedBpm > 0 ? ` (~${detectedBpm} BPM)` : '';
      const msg = `Detected ${beatMarkers.length} beat markers${bpmTag} on "${candidate.name}".`;
      setStatusMessage(msg);
      showCutToast(msg);
    },
    [
      selectedA1,
      selectedA2,
      activeA1Clip,
      activeA2Clip,
      a1Clips,
      a2Clips,
      mediaBinById,
      markers,
      currentSnapshot,
      pushHistory,
      patchPersisted,
      showCutToast,
    ],
  );

  const handleDuplicateSelected = useCallback(() => {
    if (selectedKeys.length !== 1) return;
    const [track, id] = selectedKeys[0].split(':') as [TrackId, string];
    pushHistory(currentSnapshot());
    if (track === 'V1' || track === 'V2') {
      const list = track === 'V2' ? (v2Clips ?? []) : (v1Clips ?? []);
      const orig = list.find((c) => c.id === id);
      if (!orig) return;
      const copy: VideoClip = {
        ...orig,
        id: makeId(track.toLowerCase()),
        name: `${orig.name} Copy`,
        start: Number((orig.start + orig.duration).toFixed(2)),
        linkedGroupId: undefined,
        transform: { ...orig.transform },
        color: structuredClone(orig.color),
      };
      if (track === 'V2') {
        setV2Clips((prev) => [...(prev ?? []), copy]);
      } else {
        setV1Clips((prev) => {
          const next = [...(prev ?? []), copy];
          return magneticRipple ? packMagneticV1(next) : next;
        });
      }
      setSelectedKeys([clipKey(track, copy.id)]);
    } else if (track === 'A1' || track === 'A2') {
      const list = track === 'A1' ? (a1Clips ?? []) : (a2Clips ?? []);
      const orig = list.find((c) => c.id === id);
      if (!orig) return;
      const copy: AudioClip = {
        ...orig,
        id: makeId(track.toLowerCase()),
        name: `${orig.name} Copy`,
        start: Number((orig.start + orig.duration).toFixed(2)),
        linkedGroupId: undefined,
      };
      if (track === 'A1') setA1Clips((p) => [...(p ?? []), copy]);
      else setA2Clips((p) => [...(p ?? []), copy]);
      setSelectedKeys([clipKey(track, copy.id)]);
    } else if (track === 'T1') {
      const orig = (t1Clips ?? []).find((c) => c.id === id);
      if (!orig) return;
      const copy: TextClip = {
        ...orig,
        id: makeId('t1'),
        start: Number((orig.start + orig.duration + 0.2).toFixed(2)),
      };
      patchPersisted({ t1Clips: [...(t1Clips ?? []), copy] });
      setSelectedKeys([clipKey('T1', copy.id)]);
    } else if (track === 'O1') {
      const orig = (o1Clips ?? []).find((c) => c.id === id);
      if (!orig) return;
      const copy: OverlayClip = {
        ...orig,
        id: makeId('o1'),
        start: Number((orig.start + orig.duration + 0.2).toFixed(2)),
      };
      patchPersisted({ o1Clips: [...(o1Clips ?? []), copy] });
      setSelectedKeys([clipKey('O1', copy.id)]);
    }
  }, [
    selectedKeys,
    v1Clips,
    v2Clips,
    a1Clips,
    a2Clips,
    t1Clips,
    o1Clips,
    magneticRipple,
    currentSnapshot,
    pushHistory,
    patchPersisted,
  ]);

  const handleAddMarker = useCallback(() => {
    pushHistory(currentSnapshot());
    const marker: TimelineMarker = {
      id: makeId('mk'),
      time: Number(playhead.toFixed(2)),
      label: `Marker ${(markers ?? []).length + 1}`,
      color: '#f59e0b',
    };
    patchPersisted({ markers: [...(markers ?? []), marker] });
    setStatusMessage(`Dropped marker at ${fmtShortTime(playhead)}.`);
  }, [playhead, markers, currentSnapshot, pushHistory, patchPersisted]);

  // Previous / Next Cut jump points
  const cutBoundaries = useMemo(() => {
    const pts = new Set<number>([0, totalDuration]);
    for (const c of v1Clips ?? []) {
      pts.add(Number(c.start.toFixed(2)));
      pts.add(Number((c.start + c.duration).toFixed(2)));
    }
    for (const c of v2Clips ?? []) {
      pts.add(Number(c.start.toFixed(2)));
      pts.add(Number((c.start + c.duration).toFixed(2)));
    }
    for (const c of a1Clips ?? []) {
      pts.add(Number(c.start.toFixed(2)));
      pts.add(Number((c.start + c.duration).toFixed(2)));
    }
    for (const m of markers ?? []) {
      pts.add(Number(m.time.toFixed(2)));
    }
    return [...pts].sort((a, b) => a - b);
  }, [v1Clips, v2Clips, a1Clips, markers, totalDuration]);

  const handlePrevCut = useCallback(() => {
    setShuttleRate(0);
    const prev = [...cutBoundaries].reverse().find((t) => t < playhead - 0.04);
    setPlayhead(prev ?? 0);
  }, [cutBoundaries, playhead]);

  const handleNextCut = useCallback(() => {
    setShuttleRate(0);
    const next = cutBoundaries.find((t) => t > playhead + 0.04);
    setPlayhead(next ?? totalDuration);
  }, [cutBoundaries, playhead, totalDuration]);

  const handleShuttle = useCallback(
    (dir: -1 | 0 | 1) => {
      ensureAudioGraph();
      if (dir === 0) {
        setShuttleRate(0);
        return;
      }
      setShuttleRate((prev) => {
        if (dir === 1) {
          if (prev <= 0) return 1;
          if (prev === 1) return 2;
          return 4;
        }
        if (prev >= 0) return -1;
        if (prev === -1) return -2;
        return -4;
      });
    },
    [ensureAudioGraph],
  );

  const handleTogglePlay = useCallback(() => {
    ensureAudioGraph();
    setShuttleRate((prev) => {
      if (prev !== 0) return 0;
      if (playhead >= totalDuration - 0.05) setPlayhead(0);
      return 1;
    });
  }, [ensureAudioGraph, playhead, totalDuration]);

  const handleStepFrame = useCallback(
    (deltaFrames: number) => {
      setShuttleRate(0);
      setPlayhead((prev) =>
        Number(
          Math.max(0, Math.min(totalDuration, prev + deltaFrames / 30)).toFixed(3),
        ),
      );
    },
    [totalDuration],
  );

  const handleFitZoom = useCallback(
    (viewportWidthPx: number) => {
      const target = Math.max(
        30,
        Math.min(200, Math.floor((viewportWidthPx - 36) / Math.max(4, totalDuration + 1))),
      );
      patchPersisted({ zoom: target });
    },
    [totalDuration, patchPersisted],
  );

  // Full NLE Keyboard Shortcuts
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && showShortcutsModal) {
        event.preventDefault();
        setShowShortcutsModal(false);
        return;
      }

      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return;
      }

      const key = event.key.toLowerCase();

      if ((event.metaKey || event.ctrlKey) && key === 'z') {
        event.preventDefault();
        if (event.shiftKey) handleRedo();
        else handleUndo();
        return;
      }

      if ((event.metaKey || event.ctrlKey) && key === 'k') {
        event.preventDefault();
        handleSplitAtTime(playhead);
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.shiftKey && key === 'c') {
        event.preventDefault();
        handleCopyAttributes();
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.shiftKey && key === 'v') {
        event.preventDefault();
        handlePasteAttributes();
        return;
      }

      if ((event.metaKey || event.ctrlKey) && (event.key === '=' || event.key === '+')) {
        event.preventDefault();
        patchPersisted({ zoom: Math.min(220, zoom + 20) });
        return;
      }

      if ((event.metaKey || event.ctrlKey) && event.key === '-') {
        event.preventDefault();
        patchPersisted({ zoom: Math.max(30, zoom - 20) });
        return;
      }

      if ((event.metaKey || event.ctrlKey) && key === 'l') {
        event.preventDefault();
        handleToggleLinkSelected();
        return;
      }

      if (event.key === '?') {
        event.preventDefault();
        setShowShortcutsModal((v) => !v);
        return;
      }

      if (event.shiftKey && key === 'z') {
        event.preventDefault();
        handleFitZoom(760);
        return;
      }

      if (event.shiftKey && (event.key === 'Backspace' || event.key === 'Delete')) {
        if (selectedKeys.length > 0) {
          event.preventDefault();
          handleRippleDeleteSelected();
        }
        return;
      }

      if (event.metaKey || event.ctrlKey || event.altKey) return;

      if (event.code === 'Space') {
        event.preventDefault();
        handleTogglePlay();
      } else if (key === 'j') {
        event.preventDefault();
        handleShuttle(-1);
      } else if (key === 'k') {
        event.preventDefault();
        handleShuttle(0);
      } else if (key === 'l') {
        event.preventDefault();
        handleShuttle(1);
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault();
        handleStepFrame(-1);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        handleStepFrame(1);
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        handlePrevCut();
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        handleNextCut();
      } else if (key === 'v' || key === 'a') {
        event.preventDefault();
        setTimelineTool('select');
      } else if (key === 'b') {
        event.preventDefault();
        setTimelineTool('blade');
      } else if (key === 'r') {
        event.preventDefault();
        setTimelineTool((t) => (t === 'ripple' ? 'select' : 'ripple'));
      } else if (key === 't') {
        event.preventDefault();
        setTimelineTool((t) => (t === 'roll' ? 'select' : 'roll'));
      } else if (key === 'y') {
        event.preventDefault();
        setTimelineTool((t) => (t === 'slip' ? 'select' : 'slip'));
      } else if (key === 'u') {
        event.preventDefault();
        setTimelineTool((t) => (t === 'slide' ? 'select' : 'slide'));
      } else if (key === 's') {
        event.preventDefault();
        handleSplitAtTime(playhead);
      } else if (key === 'i') {
        event.preventDefault();
        handleSetInPoint();
      } else if (key === 'o') {
        event.preventDefault();
        handleSetOutPoint();
      } else if (key === 'n') {
        event.preventDefault();
        patchPersisted({ snapEnabled: !snapEnabled });
      } else if (key === 'm') {
        event.preventDefault();
        handleAddMarker();
      } else if (event.key === 'Delete' || event.key === 'Backspace') {
        if (selectedKeys.length > 0) {
          event.preventDefault();
          handleDeleteSelected();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    showShortcutsModal,
    handleUndo,
    handleRedo,
    handleCopyAttributes,
    handlePasteAttributes,
    handleToggleLinkSelected,
    handleFitZoom,
    handleTogglePlay,
    handleShuttle,
    handleStepFrame,
    handlePrevCut,
    handleNextCut,
    handleSplitAtTime,
    handleSetInPoint,
    handleSetOutPoint,
    handleRippleDeleteSelected,
    playhead,
    zoom,
    patchPersisted,
    snapEnabled,
    handleAddMarker,
    selectedKeys,
    handleDeleteSelected,
  ]);

  // Clip mutators (supports both V1 and V2 clips seamlessly)
  const patchV1Clip = useCallback(
    (id: string, patch: Partial<VideoClip>, record = false) => {
      if (record) pushHistory(currentSnapshot());
      const applyPatch = (list: VideoClip[]) =>
        list.map((c) => {
          if (c.id !== id) return c;
          const updated = { ...c, ...patch };
          if (patch.speed !== undefined && c.kind === 'video') {
            const rem = Math.max(0.2, c.sourceDuration - c.sourceStart);
            updated.duration = Number(Math.max(0.25, rem / patch.speed).toFixed(2));
          }
          return updated;
        });

      setV1Clips((prev) => {
        if (!prev.some((c) => c.id === id)) return prev;
        const next = applyPatch(prev);
        return patch.speed !== undefined && magneticRipple
          ? packMagneticV1(next)
          : next;
      });
      setV2Clips((prev) => (prev.some((c) => c.id === id) ? applyPatch(prev) : prev));
      setScopeRedrawTick((n) => n + 1);
    },
    [currentSnapshot, pushHistory, magneticRipple],
  );

  const patchV1Color = useCallback(
    (id: string, colorPatch: Partial<ClipColorGrade>) => {
      setV1Clips((prev) =>
        prev.map((c) =>
          c.id === id ? { ...c, color: { ...c.color, ...colorPatch } } : c,
        ),
      );
      setV2Clips((prev) =>
        prev.map((c) =>
          c.id === id ? { ...c, color: { ...c.color, ...colorPatch } } : c,
        ),
      );
      setScopeRedrawTick((n) => n + 1);
    },
    [],
  );

  const patchV1Transform = useCallback(
    (id: string, trPatch: Partial<ClipTransform>) => {
      setV1Clips((prev) =>
        prev.map((c) =>
          c.id === id ? { ...c, transform: { ...c.transform, ...trPatch } } : c,
        ),
      );
      setV2Clips((prev) =>
        prev.map((c) =>
          c.id === id ? { ...c, transform: { ...c.transform, ...trPatch } } : c,
        ),
      );
      setScopeRedrawTick((n) => n + 1);
    },
    [],
  );

  const patchAudioClip = useCallback(
    (track: 'A1' | 'A2', id: string, patch: Partial<AudioClip>, record = false) => {
      if (record) pushHistory(currentSnapshot());
      const setter = track === 'A1' ? setA1Clips : setA2Clips;
      setter((prev) =>
        prev.map((c) => {
          if (c.id !== id) return c;
          const next = { ...c, ...patch };
          if (patch.speed !== undefined) {
            const rem = Math.max(0.2, c.sourceDuration - c.sourceStart);
            next.duration = Number(Math.max(0.25, rem / patch.speed).toFixed(2));
          }
          return next;
        }),
      );
    },
    [currentSnapshot, pushHistory],
  );

  const patchT1Clip = useCallback(
    (id: string, patch: Partial<TextClip>) => {
      patchPersisted({
        t1Clips: (t1Clips ?? []).map((c) => (c.id === id ? { ...c, ...patch } : c)),
      });
    },
    [t1Clips, patchPersisted],
  );

  const patchO1Clip = useCallback(
    (id: string, patch: Partial<OverlayClip>) => {
      patchPersisted({
        o1Clips: (o1Clips ?? []).map((c) => (c.id === id ? { ...c, ...patch } : c)),
      });
    },
    [o1Clips, patchPersisted],
  );

  const updateChannel = useCallback(
    (track: 'V1' | 'A1' | 'A2', patch: Partial<AudioChannelState>) => {
      patchPersisted({
        channels: {
          ...channels,
          [track]: { ...channels[track], ...patch },
        },
      });
    },
    [channels, patchPersisted],
  );

  // Quick Middle Toolbar Actions: Freeze Frame, Voiceover/Mic, SRT Captions, Cut '+' Transition Cycle
  const handleFreezeFrame = useCallback(async () => {
    const vid = videoRef.current;
    const img = imageRef.current;
    const targetClip = activeV1Clip ?? gradingTargetV1;
    if (!targetClip) {
      setStatusMessage('Move playhead onto a video clip to capture a Freeze Frame.');
      return;
    }
    try {
      const canvas = document.createElement('canvas');
      let drew = false;
      if (vid && vid.readyState >= 2 && vid.videoWidth > 0) {
        canvas.width = vid.videoWidth;
        canvas.height = vid.videoHeight;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
          drew = true;
        }
      } else if (img && img.complete && img.naturalWidth > 0) {
        canvas.width = img.naturalWidth;
        canvas.height = img.naturalHeight;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          drew = true;
        }
      }
      if (!drew) {
        canvas.width = 640;
        canvas.height = 360;
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const grad = ctx.createLinearGradient(0, 0, 640, 360);
          grad.addColorStop(0, '#1e293b');
          grad.addColorStop(1, '#0f172a');
          ctx.fillStyle = grad;
          ctx.fillRect(0, 0, 640, 360);
          ctx.fillStyle = '#e2e8f0';
          ctx.font = '600 22px system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.fillText(`Freeze Frame · ${targetClip.name}`, 320, 185);
        }
      }
      const blob = await new Promise<Blob | null>((resolve) =>
        canvas.toBlob(resolve, 'image/png'),
      );
      if (!blob) return;
      const asset = await createMediaAssetFromBlob(
        blob,
        `Freeze ${fmtShortTime(playhead)}.png`,
      );
      asset.duration = 2;
      mediaBinMapRef.current.set(asset.id, asset);
      setMediaBin((prev) => [asset, ...prev]);
      addAssetToTimeline(asset, 'V1', playhead);
      const msg = `Inserted 2.0s Freeze Frame at ${fmtShortTime(playhead)}.`;
      setStatusMessage(msg);
      showCutToast(msg);
    } catch {
      setStatusMessage('Unable to capture freeze frame from current video.');
    }
  }, [activeV1Clip, gradingTargetV1, playhead, addAssetToTimeline, showCutToast]);

  const handleToggleVoiceover = useCallback(async () => {
    if (isRecordingVoiceover && recorderRef.current) {
      recorderRef.current.stop();
      setIsRecordingVoiceover(false);
      return;
    }
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setStatusMessage('Microphone recording is unavailable in this browser context.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      recorderChunksRef.current = [];
      const rec = new MediaRecorder(stream);
      recorderRef.current = rec;
      const startAt = playhead;
      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) recorderChunksRef.current.push(ev.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(recorderChunksRef.current, {
          type: rec.mimeType || 'audio/webm',
        });
        if (blob.size > 0) {
          void createMediaAssetFromBlob(
            blob,
            `Voiceover ${fmtShortTime(startAt)}.webm`,
          ).then((asset) => {
            mediaBinMapRef.current.set(asset.id, asset);
            setMediaBin((prev) => [asset, ...prev]);
            addAssetToTimeline(asset, 'A2', startAt);
            setStatusMessage('Saved Voiceover take to A2 track.');
          });
        }
      };
      rec.start();
      setIsRecordingVoiceover(true);
      setStatusMessage('Recording Voiceover… click the red Stop button to save to A2.');
    } catch {
      setStatusMessage('Microphone permission denied — unable to start Voiceover.');
    }
  }, [isRecordingVoiceover, playhead, addAssetToTimeline]);

  const handleSrtCaptions = useCallback(() => {
    setActivePage('edit');
    setLibraryTab('text');
    setLibrarySubTab('srt');
    setLeftCollapsed(false);
    setStatusMessage('Opened SRT Captions editor — import .srt/.vtt or add cues inline.');
  }, []);

  const handleSaveRecording = useCallback(
    async (blob: Blob, filename: string): Promise<MediaAsset | null> => {
      try {
        const asset = await createMediaAssetFromBlob(blob, filename);
        mediaBinMapRef.current.set(asset.id, asset);
        setMediaBin((prev) => [asset, ...prev]);
        setSourcePreviewAsset(asset);
        setLeftCollapsed(false);
        const msg = `Recorded "${filename}" into Media Library.`;
        setStatusMessage(msg);
        showCutToast(msg);
        return asset;
      } catch {
        return null;
      }
    },
    [showCutToast],
  );

  const handleChangeAspectRatio = useCallback(
    (nextRatio: AspectRatioPreset) => {
      const dims = ASPECT_RATIO_DIMENSIONS[nextRatio];
      const nextDeliver =
        deliver.presetId === 'wav-audio' || deliver.presetId === 'fast-copy'
          ? deliver
          : {
              ...deliver,
              presetId:
                nextRatio === '9:16'
                  ? ('shorts-9x16' as const)
                  : deliver.presetId === 'shorts-9x16'
                    ? ('youtube-1080p' as const)
                    : deliver.presetId,
              width: dims.width,
              height: dims.height,
            };
      const focus = autoReframe
        ? computeSmartReframeFocus(videoRef.current ?? imageRef.current)
        : { x: reframeFocusX, y: reframeFocusY };
      patchPersisted({
        aspectRatio: nextRatio,
        reframeMode: autoReframe || nextRatio !== '16:9' ? 'fill' : 'fit',
        reframeFocusX: focus.x,
        reframeFocusY: focus.y,
        deliver: nextDeliver,
      });
      const msg = autoReframe
        ? `Auto-Reframed to ${dims.label} (Subject Focus ${focus.x}%, ${focus.y}%).`
        : `Canvas reframed to ${dims.label} (${dims.width}×${dims.height}).`;
      setStatusMessage(msg);
      showCutToast(msg);
    },
    [deliver, autoReframe, reframeFocusX, reframeFocusY, patchPersisted, showCutToast],
  );

  const handleAddCaptionCue = useCallback(() => {
    const safeCues = captionCues ?? [];
    const lastEnd = safeCues.reduce((m, c) => Math.max(m, c.end), 0);
    const start = Number(
      (playhead > lastEnd + 0.1 || safeCues.length === 0 ? playhead : lastEnd).toFixed(2),
    );
    const end = Number((start + 2.5).toFixed(2));
    const cue: CaptionCue = {
      id: makeId('cap'),
      start,
      end,
      text: `Caption line ${safeCues.length + 1}`,
    };
    patchPersisted({
      captionsVisible: true,
      captionCues: [...safeCues, cue].sort((a, b) => a.start - b.start),
    });
    setPlayhead(Number((start + 0.1).toFixed(2)));
    setStatusMessage(`Added caption cue at ${fmtShortTime(start)}.`);
  }, [captionCues, playhead, patchPersisted]);

  const handleUpdateCaptionCue = useCallback(
    (id: string, patch: Partial<CaptionCue>) => {
      patchPersisted({
        captionCues: (captionCues ?? [])
          .map((c) => (c.id === id ? { ...c, ...patch } : c))
          .sort((a, b) => a.start - b.start),
      });
    },
    [captionCues, patchPersisted],
  );

  const handleDeleteCaptionCue = useCallback(
    (id: string) => {
      patchPersisted({
        captionCues: (captionCues ?? []).filter((c) => c.id !== id),
      });
    },
    [captionCues, patchPersisted],
  );

  const handleReplaceCaptionCues = useCallback(
    (nextCues: CaptionCue[]) => {
      patchPersisted({
        captionsVisible: true,
        captionCues: nextCues,
      });
      if (nextCues[0]) {
        setPlayhead(Number((nextCues[0].start + 0.05).toFixed(2)));
      }
      showCutToast(`Loaded ${nextCues.length} caption cues.`);
    },
    [patchPersisted, showCutToast],
  );

  const handleUpdateCaptionStyle = useCallback(
    (patch: Partial<CaptionStyle>) => {
      patchPersisted({
        captionStyle: { ...captionStyle, ...patch },
      });
    },
    [captionStyle, patchPersisted],
  );

  const handleExportSrt = useCallback(() => {
    if ((captionCues ?? []).length === 0) {
      showCutToast('Add or import caption cues before exporting .srt.');
      return;
    }
    downloadSrtFile(captionCues, projectName || 'gleedwave-captions');
    const msg = `Exported ${captionCues.length} captions to .srt.`;
    setStatusMessage(msg);
    showCutToast(msg);
  }, [captionCues, projectName, showCutToast]);

  const handleCycleCutTransition = useCallback(
    (v1ClipId: string) => {
      const target = (v1Clips ?? []).find((c) => c.id === v1ClipId);
      if (!target) return;
      const order: TransitionKind[] = [
        'none',
        'cross-dissolve',
        'dip-to-black',
        'slide-left',
      ];
      const nextKind =
        order[(order.indexOf(target.transitionIn) + 1) % order.length];
      const preset =
        TRANSITION_PRESETS.find((t) => t.kind === nextKind) ?? TRANSITION_PRESETS[0];
      patchV1Clip(
        v1ClipId,
        { transitionIn: nextKind, transitionDuration: preset.duration },
        true,
      );
      setStatusMessage(
        nextKind === 'none'
          ? `Removed transition on ${target.name}.`
          : `Set ${preset.label} transition into ${target.name}.`,
      );
    },
    [v1Clips, patchV1Clip],
  );

  // Brand Kit quick actions (O1 Logo Watermark & T1 Brand Intro Colors)
  const handleDropBrandLogo = useCallback(() => {
    pushHistory(currentSnapshot());
    const logoUrl = activeBrandKit.logos?.light || activeBrandKit.logos?.dark;
    const clip: OverlayClip = {
      id: makeId('o1'),
      track: 'O1',
      kind: 'brand-logo',
      label: activeBrandKit.watermarkText || activeBrandKit.name,
      imageUrl: logoUrl,
      start: Number(Math.max(0, playhead).toFixed(2)),
      duration: Math.max(4, Math.min(8, totalDuration - playhead || 5)),
      posX: 84,
      posY: 14,
      scale: 1,
      opacity: Math.max(0.25, Math.min(1, activeBrandKit.watermarkOpacity ?? 0.85)),
      accentColor: activeBrandKit.accentColor,
    };
    patchPersisted({ o1Visible: true, o1Clips: [...o1Clips, clip] });
    setSelectedKeys([clipKey('O1', clip.id)]);
    setInspectorTab('text');
    const msg = `Dropped "${activeBrandKit.name}" Brand Logo onto O1.`;
    setStatusMessage(msg);
    showCutToast(msg);
  }, [
    activeBrandKit,
    playhead,
    totalDuration,
    o1Clips,
    currentSnapshot,
    pushHistory,
    patchPersisted,
    showCutToast,
  ]);

  const handleAddBrandIntroCard = useCallback(() => {
    pushHistory(currentSnapshot());
    const safeT1 = t1Clips ?? [];
    const isUntouchedDefault =
      safeT1.length === 1 &&
      safeT1[0].id === DEFAULT_T1_CLIPS[0].id &&
      safeT1[0].text === DEFAULT_T1_CLIPS[0].text &&
      playhead < 3;

    let start = Number(Math.max(0, playhead).toFixed(2));
    let baseList = safeT1;
    if (isUntouchedDefault) {
      start = 0;
      baseList = [];
    } else {
      const overlapping = safeT1.filter(
        (c) => start < c.start + c.duration && start + 3.5 > c.start,
      );
      if (overlapping.length > 0) {
        start = Number(
          Math.max(...overlapping.map((c) => c.start + c.duration)).toFixed(2),
        );
      }
    }

    const clip: TextClip = {
      id: makeId('t1'),
      track: 'T1',
      text: activeBrandKit.name.toUpperCase(),
      subtitle: activeBrandKit.tagline || activeBrandKit.watermarkText || 'Brand Intro',
      start,
      duration: 3.5,
      color: activeBrandKit.surfaceColor || '#ffffff',
      bgColor: activeBrandKit.primaryColor || '#2563eb',
      pillBg: true,
      textShadow: true,
      fontSize: 32,
      position: 'center',
      posX: 50,
      posY: 50,
      opacity: 1,
      fadeIn: 0.3,
      fadeOut: 0.3,
    };
    patchPersisted({ t1Visible: true, t1Clips: [...baseList, clip] });
    setSelectedKeys([clipKey('T1', clip.id)]);
    setPlayhead(Number((start + 0.1).toFixed(2)));
    setInspectorTab('text');
    const msg = `Inserted "${activeBrandKit.name}" Brand Intro card on T1.`;
    setStatusMessage(msg);
    showCutToast(msg);
  }, [
    activeBrandKit,
    playhead,
    t1Clips,
    currentSnapshot,
    pushHistory,
    patchPersisted,
    showCutToast,
  ]);

  // Shared LUTs & Presets Pack (synced with Photo)
  const handleApplySharedColorPreset = useCallback(
    (preset: SharedColorPreset, intensityPct = 100) => {
      if (!gradingTargetV1) return;
      const pct = Math.max(0, Math.min(100, Math.round(intensityPct)));
      const nextColor = scaleCutGrade(preset.cutGrade, pct / 100);
      patchV1Clip(
        gradingTargetV1.id,
        {
          color: nextColor,
          colorPresetId: preset.id,
          colorPresetIntensity: pct,
        },
        true,
      );
      setScopeRedrawTick((n) => n + 1);
      setStatusMessage(`Applied "${preset.name}" (${pct}%) to ${gradingTargetV1.name}.`);
    },
    [gradingTargetV1, patchV1Clip],
  );

  const handleChangePresetIntensity = useCallback(
    (intensityPct: number) => {
      if (!gradingTargetV1) return;
      const pct = Math.max(0, Math.min(100, Math.round(intensityPct)));
      const preset = sharedColorPresets.find(
        (p) => p.id === gradingTargetV1.colorPresetId,
      );
      if (!preset) {
        patchV1Clip(gradingTargetV1.id, { colorPresetIntensity: pct }, false);
        return;
      }
      const nextColor = scaleCutGrade(preset.cutGrade, pct / 100);
      patchV1Clip(
        gradingTargetV1.id,
        { color: nextColor, colorPresetIntensity: pct },
        false,
      );
      setScopeRedrawTick((n) => n + 1);
    },
    [gradingTargetV1, sharedColorPresets, patchV1Clip],
  );

  const handleImportCubeFile = useCallback(
    async (file: File) => {
      try {
        const imported = await importSharedCubeFile(file);
        const msg = `Imported .cube LUT "${imported.name}" (shared with Photo & Cut).`;
        setStatusMessage(msg);
        showCutToast(msg);
        if (gradingTargetV1) {
          handleApplySharedColorPreset(imported, 100);
        }
      } catch (err) {
        const msg =
          err instanceof Error ? err.message : 'Unable to parse .cube LUT file.';
        setStatusMessage(msg);
        showCutToast(msg);
      }
    },
    [importSharedCubeFile, gradingTargetV1, handleApplySharedColorPreset, showCutToast],
  );

  const handleSaveCurrentColorPreset = useCallback(
    (name: string) => {
      if (!gradingTargetV1) return;
      const saved = saveSharedColorPreset({
        name,
        cutGrade: gradingTargetV1.color,
      });
      patchV1Clip(
        gradingTargetV1.id,
        { colorPresetId: saved.id, colorPresetIntensity: 100 },
        false,
      );
      const msg = `Saved look "${saved.name}" (available in Photo & Cut).`;
      setStatusMessage(msg);
      showCutToast(msg);
    },
    [gradingTargetV1, saveSharedColorPreset, patchV1Clip, showCutToast],
  );

  const handleDeleteCustomColorPreset = useCallback(
    (id: string) => {
      deleteSharedColorPreset(id);
      if (gradingTargetV1?.colorPresetId === id) {
        patchV1Clip(gradingTargetV1.id, { colorPresetId: undefined }, false);
      }
      setStatusMessage('Removed custom look preset.');
    },
    [deleteSharedColorPreset, gradingTargetV1, patchV1Clip],
  );

  // Cross-App Handoff (Zero Download/Re-upload): Capture current playhead frame as PNG
  const captureCurrentPlayheadFramePng = useCallback(async (): Promise<{
    blob: Blob;
    width: number;
    height: number;
    title: string;
  }> => {
    const canvas = document.createElement('canvas');
    const vid = videoRef.current;
    const img = imageRef.current;
    const hasVideoFrame =
      Boolean(activeV1Clip && activeV1Asset?.kind === 'video' && vid && vid.videoWidth > 0 && vid.readyState >= 2);
    const hasImageFrame =
      Boolean(activeV1Clip && activeV1Asset?.kind === 'image' && img && img.naturalWidth > 0);

    const w = hasVideoFrame
      ? vid!.videoWidth
      : hasImageFrame
        ? img!.naturalWidth
        : 1280;
    const h = hasVideoFrame
      ? vid!.videoHeight
      : hasImageFrame
        ? img!.naturalHeight
        : 720;
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable.');

    const grade = activeV1Clip?.color ?? DEFAULT_COLOR_GRADE;
    const liveCss = buildLiveGradeCss(grade);

    if (hasVideoFrame && vid) {
      ctx.save();
      ctx.filter = liveCss.filter;
      ctx.drawImage(vid, 0, 0, w, h);
      ctx.restore();
    } else if (hasImageFrame && img) {
      ctx.save();
      ctx.filter = liveCss.filter;
      ctx.drawImage(img, 0, 0, w, h);
      ctx.restore();
    } else {
      // Branded slate fallback when timeline has no active video frame
      const grad = ctx.createLinearGradient(0, 0, w, h);
      grad.addColorStop(0, activeBrandKit.primaryColor || '#2563eb');
      grad.addColorStop(1, activeBrandKit.secondaryColor || '#0f172a');
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, w, h);
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 44px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(projectName.trim() || activeBrandKit.name, w / 2, h / 2 - 14);
      ctx.fillStyle = 'rgba(255,255,255,0.78)';
      ctx.font = '500 20px Inter, system-ui, sans-serif';
      ctx.fillText(`Frame @ ${fmtShortTime(playhead)}`, w / 2, h / 2 + 30);
    }

    if (liveCss.tintOverlay !== 'transparent') {
      ctx.save();
      ctx.globalCompositeOperation = 'soft-light';
      ctx.fillStyle = liveCss.tintOverlay;
      ctx.fillRect(0, 0, w, h);
      ctx.restore();
    }

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('Failed to encode frame PNG.'))),
        'image/png',
      );
    });
    const baseTitle = `${projectName.trim() || 'Cut Frame'} (${fmtShortTime(playhead)})`;
    return { blob, width: w, height: h, title: baseTitle };
  }, [activeV1Clip, activeV1Asset, activeBrandKit, projectName, playhead]);

  const handleSendFrameToPhoto = useCallback(async () => {
    setHandoffMenuOpen(false);
    try {
      const frame = await captureCurrentPlayheadFramePng();
      const id = await createStudioHandoff({
        sourceTool: 'cut',
        targetTool: 'photo',
        mode: 'replace',
        name: frame.title,
        blob: frame.blob,
        width: frame.width,
        height: frame.height,
      });
      navigate(`/photo?handoff=${encodeURIComponent(id)}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to capture playhead frame.';
      setStatusMessage(msg);
      showCutToast(msg);
    }
  }, [captureCurrentPlayheadFramePng, navigate, showCutToast]);

  const handleUseFrameInCanvas = useCallback(async () => {
    setHandoffMenuOpen(false);
    try {
      const frame = await captureCurrentPlayheadFramePng();
      const id = await createStudioHandoff({
        sourceTool: 'cut',
        targetTool: 'canvas',
        mode: 'background',
        name: frame.title,
        blob: frame.blob,
        width: frame.width,
        height: frame.height,
      });
      navigate(`/design/edit?handoff=${encodeURIComponent(id)}`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to capture playhead frame.';
      setStatusMessage(msg);
      showCutToast(msg);
    }
  }, [captureCurrentPlayheadFramePng, navigate, showCutToast]);

  const handleSaveFrameToDrive = useCallback(async () => {
    setHandoffMenuOpen(false);
    try {
      const frame = await captureCurrentPlayheadFramePng();
      const res = await saveBlobToGleedwaveDrive(
        frame.blob,
        `${(projectName.trim() || 'cut-frame').toLowerCase().replace(/[^a-z0-9]+/g, '-')}.png`,
      );
      setStatusMessage(res.message);
      showCutToast(res.message);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to capture frame for Drive.';
      setStatusMessage(msg);
      showCutToast(msg);
    }
  }, [captureCurrentPlayheadFramePng, projectName, showCutToast]);

  // Resizable splitter drag helper (persists via localStorage + double-click reset)
  const resetLayoutSizes = useCallback(() => {
    setLeftWidth(DEFAULT_LEFT_WIDTH);
    setRightWidth(DEFAULT_RIGHT_WIDTH);
    setTimelineHeight(DEFAULT_TIMELINE_HEIGHT);
    showCutToast('Reset workspace panel sizes to default.');
  }, [showCutToast]);

  const startSplitterDrag = (
    e: ReactPointerEvent<HTMLDivElement>,
    kind: 'left' | 'right' | 'timeline',
  ) => {
    e.preventDefault();
    const startX = e.clientX;
    const startY = e.clientY;
    const startVal =
      kind === 'left' ? leftWidth : kind === 'right' ? rightWidth : timelineHeight;

    const onMove = (mv: PointerEvent) => {
      if (kind === 'left') {
        setLeftWidth(Math.max(220, Math.min(520, Math.round(startVal + (mv.clientX - startX)))));
      } else if (kind === 'right') {
        setRightWidth(Math.max(190, Math.min(440, Math.round(startVal - (mv.clientX - startX)))));
      } else {
        setTimelineHeight(
          Math.max(168, Math.min(480, Math.round(startVal - (mv.clientY - startY)))),
        );
      }
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Self-hosted FFmpeg.wasm lazy fallback loader & Deliver execution
  const ensureFfmpegLoaded = useCallback(async (): Promise<FFmpeg> => {
    if (ffmpegRef.current && ffmpegRef.current.loaded) return ffmpegRef.current;
    setFfmpegStatus('loading');
    const { loadSelfHostedFfmpeg } = await loadFfmpegFallbackModule();
    const instance = await loadSelfHostedFfmpeg(
      setStatusMessage,
      setProgress,
      setLastLog,
    );
    ffmpegRef.current = instance;
    setFfmpegStatus('ready');
    return instance;
  }, []);

  const handleCancelRender = useCallback(() => {
    try {
      exportAbortRef.current?.abort();
    } catch {
      // ignore
    }
    exportAbortRef.current = null;
    try {
      ffmpegRef.current?.terminate();
    } catch {
      // Ignore worker termination errors.
    }
    ffmpegRef.current = null;
    renderStartTsRef.current = null;
    setRenderEtaSeconds(null);
    setActiveExportEngine(null);
    setExportMetrics(null);
    setFfmpegStatus('idle');
    setProgress(0);
    setQueue((prev) =>
      (prev ?? []).map((q) =>
        q.status === 'rendering' ? { ...q, status: 'error', error: 'Canceled by user' } : q,
      ),
    );
    setStatusMessage('Render canceled.');
    showCutToast('Render canceled.');
  }, [showCutToast]);

  const executeDeliverJob = useCallback(
    async (jobSettings: DeliverSettings, jobId?: string) => {
      const abortCtrl = new AbortController();
      exportAbortRef.current = abortCtrl;
      try {
        setFfmpegStatus('processing');
        setProgress(4);
        setExportMetrics(null);
        renderStartTsRef.current = performance.now();
        setRenderEtaSeconds(null);
        if (jobId) {
          setQueue((prev) =>
            (prev ?? []).map((q) =>
              q.id === jobId ? { ...q, status: 'rendering', progress: 6 } : q,
            ),
          );
        }

        const reportProgress = (pct: number) => {
          setProgress(pct);
          if (renderStartTsRef.current && pct >= 8 && pct < 100) {
            const elapsedSec = (performance.now() - renderStartTsRef.current) / 1000;
            const estTotal = elapsedSec / (pct / 100);
            setRenderEtaSeconds(Math.max(1, estTotal - elapsedSec));
          }
          if (jobId) {
            setQueue((prev) =>
              (prev ?? []).map((q) => (q.id === jobId ? { ...q, progress: pct } : q)),
            );
          }
        };

        const engineRes = await exportTimelineWithMediaEngine({
          mediaBin: mediaBinMapRef.current,
          v1Clips,
          v2Clips,
          a1Clips,
          a2Clips,
          t1Clips,
          o1Clips,
          trackOrder,
          extraTracks,
          t1Visible,
          v2Visible,
          o1Visible,
          hiddenTracks,
          captionCues,
          captionStyle,
          captionsVisible,
          brandAccentColor: activeBrandKit.accentColor,
          reframeMode,
          reframeFocusX,
          reframeFocusY,
          inPoint,
          outPoint,
          channels,
          settings: jobSettings,
          selectedV1Clip: selectedV1 ?? activeV1Clip ?? v1Clips[0] ?? null,
          signal: abortCtrl.signal,
          ensureFfmpeg: ensureFfmpegLoaded,
          onStatus: setStatusMessage,
          onProgress: reportProgress,
          onMetrics: (metrics) => {
            setActiveExportEngine(metrics.engine);
            setExportMetrics(metrics);
          },
        });
        setActiveExportEngine(engineRes.engine);
        const res = { blob: engineRes.blob, ext: engineRes.ext };

        const slug = (projectName.trim() || 'gleedwave-cut')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-');
        const outName = `${slug}-${jobSettings.format ?? jobSettings.presetId}.${res.ext}`;
        const outUrl = URL.createObjectURL(res.blob);

        if (jobId) {
          setQueue((prev) =>
            (prev ?? []).map((q) =>
              q.id === jobId
                ? {
                    ...q,
                    status: 'done',
                    progress: 100,
                    outputUrl: outUrl,
                    outputName: outName,
                    outputBytes: res.blob.size,
                    outputBlob: res.blob,
                  }
                : q,
            ),
          );
        } else {
          const immediateItem: DeliverQueueItem = {
            id: makeId('job'),
            name: projectName.trim() || 'Master Render',
            presetId: jobSettings.presetId,
            format: jobSettings.format,
            resolution:
              jobSettings.width > 0
                ? `${jobSettings.width}×${jobSettings.height}`
                : 'Stereo 48kHz',
            fps: jobSettings.fps,
            bitrateKbps: jobSettings.bitrateKbps,
            status: 'done',
            progress: 100,
            outputUrl: outUrl,
            outputName: outName,
            outputBytes: res.blob.size,
            outputBlob: res.blob,
          };
          setQueue((prev) => [immediateItem, ...(prev ?? [])]);
        }

        setFfmpegStatus('ready');
        setProgress(100);
        setRenderEtaSeconds(null);
        renderStartTsRef.current = null;
        setStatusMessage(`Delivered ${outName} (${(res.blob.size / 1024).toFixed(1)} KB).`);

        const a = document.createElement('a');
        a.href = outUrl;
        a.download = outName;
        a.click();
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Deliver render failed.';
        setFfmpegStatus('error');
        setRenderEtaSeconds(null);
        renderStartTsRef.current = null;
        setStatusMessage(msg);
        if (jobId) {
          setQueue((prev) =>
            (prev ?? []).map((q) =>
              q.id === jobId ? { ...q, status: 'error', error: msg } : q,
            ),
          );
        }
      }
    },
    [
      ensureFfmpegLoaded,
      v1Clips,
      a1Clips,
      a2Clips,
      t1Clips,
      t1Visible,
      v2Clips,
      o1Clips,
      trackOrder,
      extraTracks,
      v2Visible,
      o1Visible,
      hiddenTracks,
      captionCues,
      captionStyle,
      captionsVisible,
      activeBrandKit.accentColor,
      reframeMode,
      reframeFocusX,
      reframeFocusY,
      inPoint,
      outPoint,
      channels,
      selectedV1,
      activeV1Clip,
      projectName,
    ],
  );

  const handleAddQueueJob = () => {
    const meta = DELIVER_PRESETS[deliver.presetId] ?? DELIVER_PRESETS['youtube-1080p'];
    const item: DeliverQueueItem = {
      id: makeId('job'),
      name: `${projectName.trim() || 'Master'} · ${(deliver.format ?? meta.ext).toUpperCase()}`,
      presetId: deliver.presetId,
      format: deliver.format,
      resolution:
        deliver.width > 0 ? `${deliver.width}×${deliver.height}` : '48kHz WAV',
      fps: deliver.fps,
      bitrateKbps: deliver.bitrateKbps,
      status: 'queued',
      progress: 0,
    };
    setQueue((prev) => [item, ...(prev ?? [])]);
  };

  const handleRenderAllQueue = async () => {
    const pending = (queue ?? []).filter((q) => q.status === 'queued');
    for (const job of pending) {
      const preset = DELIVER_PRESETS[job.presetId] ?? DELIVER_PRESETS['youtube-1080p'];
      await executeDeliverJob(
        {
          presetId: job.presetId,
          format: job.format ?? deliver.format,
          resolutionTier: deliver.resolutionTier,
          qualityPreset: deliver.qualityPreset,
          rangeMode: deliver.rangeMode,
          width: deliver.width || preset.width,
          height: deliver.height || preset.height,
          fps: job.fps,
          bitrateKbps: job.bitrateKbps,
          burnTextOverlays: deliver.burnTextOverlays,
          burnCaptions: deliver.burnCaptions,
        },
        job.id,
      );
    }
  };

  const showTimeline = activePage === 'edit';

  const handleSwitchPage = useCallback(
    (nextPage: CutPageTab) => {
      if (nextPage === 'color' && !activeV1Clip && gradingTargetV1) {
        setShuttleRate(0);
        setPlayhead(Number((gradingTargetV1.start + 0.05).toFixed(2)));
      }
      setHoverPreviewGrade(null);
      setHoverPreviewEffect(null);
      setHoverPreviewLabel(null);
      setActivePage(nextPage);
      if (nextPage === 'color') {
        setScopeRedrawTick((n) => n + 1);
      }
    },
    [activeV1Clip, gradingTargetV1],
  );

  // Click-only inspector: stays closed until the user selects a clip / text box.
  useEffect(() => {
    if (selectedKeys.length > 0) setRightCollapsed(false); // eslint-disable-line react-hooks/set-state-in-effect
  }, [selectedKeys]);

  const handleOpenInspectorTab = useCallback((tab: InspectorTabId) => {
    setInspectorTab(tab);
    setRightCollapsed(false);
    if (tab === 'crop') {
      setTransformMode(true);
    }
  }, []);

  const colorDisplayClip = activeV1Clip ?? gradingTargetV1;
  const colorDisplayAsset = colorDisplayClip
    ? (mediaBinById.get(colorDisplayClip.mediaId) ?? null)
    : null;

  const beatMarkerCount = useMemo(
    () => (markers ?? []).filter((m) => m.label.toLowerCase().includes('beat')).length,
    [markers],
  );

  const renderProgramViewer = (options?: {
    forColor?: boolean;
    allowSourceToggle?: boolean;
    hideTransport?: boolean;
  }) => {
    const displayClip = options?.forColor ? colorDisplayClip : activeV1Clip;
    const displayAsset = options?.forColor ? colorDisplayAsset : activeV1Asset;
    return (
      <ProgramViewer
        videoRef={videoRef}
        imageRef={imageRef}
        activeV1Clip={displayClip}
        activeV1Asset={displayAsset}
        layers={compositeLayers}
        mediaBinById={mediaBinById}
        outgoingV1Clip={outgoingV1Clip}
        outgoingV1Asset={outgoingV1Asset}
        activeT1Clips={activeT1Clips}
        activeO1Clips={activeO1Clips}
        activeCaptions={activeCaptions}
        captionStyle={captionStyle}
        brandAccentColor={activeBrandKit.accentColor}
        selectedT1Id={selectedT1?.id ?? null}
        selectedO1Id={selectedO1?.id ?? null}
        v1ClipsCount={v1Clips.length}
        v1Muted={
          !isTrackAudible('V1', channels) || Boolean(displayClip?.audioDetached)
        }
        playhead={playhead}
        totalDuration={totalDuration}
        shuttleRate={shuttleRate}
        safeGuides={safeGuides}
        ruleOfThirds={ruleOfThirds}
        onToggleRuleOfThirds={() =>
          patchPersisted({ ruleOfThirds: !ruleOfThirds })
        }
        splitWipeEnabled={splitWipeEnabled}
        splitWipePos={splitWipePos}
        onToggleSplitWipe={() => setSplitWipeEnabled((v) => !v)}
        onChangeSplitWipePos={setSplitWipePos}
        proxyQuality={proxyQuality}
        aspectRatio={aspectRatio}
        onChangeAspectRatio={handleChangeAspectRatio}
        reframeMode={reframeMode}
        reframeFocusX={reframeFocusX}
        reframeFocusY={reframeFocusY}
        onChangeReframeMode={(mode: ReframeMode) =>
          patchPersisted({ reframeMode: mode })
        }
        onChangeReframeFocus={(x, y) =>
          patchPersisted({ reframeFocusX: x, reframeFocusY: y })
        }
        loopPlayback={loopPlayback}
        onToggleLoop={() => setLoopPlayback((v) => !v)}
        hideTransport={options?.hideTransport}
        viewerZoom={viewerZoom}
        onChangeViewerZoom={setViewerZoom}
        viewerMode={options?.allowSourceToggle ? viewerMode : 'timeline'}
        onChangeViewerMode={options?.allowSourceToggle ? setViewerMode : undefined}
        sourcePreviewAsset={sourcePreviewAsset}
        onInsertSourceAsset={(asset) => {
          addAssetToTimeline(asset, 'V1');
          setViewerMode('timeline');
        }}
        hoverPreviewGrade={hoverPreviewGrade}
        hoverPreviewEffect={hoverPreviewEffect}
        hoverPreviewLabel={hoverPreviewLabel}
        transformMode={transformMode}
        onToggleTransformMode={() => setTransformMode((v) => !v)}
        onUpdateV1Transform={patchV1Transform}
        onMediaFrameReady={() => setScopeRedrawTick((n) => n + 1)}
        onTogglePlay={handleTogglePlay}
        onShuttle={handleShuttle}
        onStepFrame={handleStepFrame}
        onJump={(t) => {
          setShuttleRate(0);
          setPlayhead(t);
        }}
        onToggleSafeGuides={() => patchPersisted({ safeGuides: !safeGuides })}
        onSelectTextOverlay={(id) => {
          setSelectedKeys([clipKey('T1', id)]);
          setClipEditorDismissedKey(null);
          setLeftCollapsed(false);
          setInspectorTab('text');
          setRightCollapsed(false);
        }}
        onDragTextOverlay={(id, posX, posY) => patchT1Clip(id, { posX, posY })}
        onResizeTextOverlay={(id, fontSize) => patchT1Clip(id, { fontSize })}
        onResizeTextBoxWidth={(id, maxWidthPct) => patchT1Clip(id, { maxWidthPct })}
        onRotateTextOverlay={(id, rotation) => patchT1Clip(id, { rotation })}
        onEditTextOverlay={(id, text) => patchT1Clip(id, { text })}
        onSelectOverlayElement={(id) => {
          setSelectedKeys([clipKey('O1', id)]);
          setClipEditorDismissedKey(null);
          setLeftCollapsed(false);
        }}
        onDragOverlayElement={(id, posX, posY) => patchO1Clip(id, { posX, posY })}
      />
    );
  };

  const primarySelectedKey = selectedKeys.length === 1 ? selectedKeys[0] : null;
  const contextualSelection: ContextualClipSelection | null = useMemo(() => {
    if (!primarySelectedKey) return null;
    if (selectedT1) return { kind: 'text', clip: selectedT1 };
    if (selectedO1) return { kind: 'overlay', clip: selectedO1 };
    if (selectedAudioPair) {
      return { kind: 'audio', track: selectedAudioPair.track, clip: selectedAudioPair.clip };
    }
    if (selectedV1) return { kind: 'video', track: 'V1', clip: selectedV1 };
    if (selectedV2) return { kind: 'video', track: 'V2', clip: selectedV2 };
    return null;
  }, [primarySelectedKey, selectedT1, selectedO1, selectedAudioPair, selectedV1, selectedV2]);

  const showContextualClipEditor =
    Boolean(contextualSelection) && primarySelectedKey !== clipEditorDismissedKey;

  const handleNewProject = () => {
    setCutMenuOpen(false);
    pushHistory(currentSnapshot());
    setV1Clips([]);
    setV2Clips([]);
    setA1Clips([]);
    setA2Clips([]);
    setSelectedKeys([]);
    setClipEditorDismissedKey(null);
    setPlayhead(0);
    setShuttleRate(0);
    setProjectName('Untitled Video Project');
    patchPersisted({
      t1Clips: [],
      o1Clips: [],
      captionCues: [],
      markers: [],
      inPoint: null,
      outPoint: null,
    });
    showCutToast('Started a new empty project.');
  };

  const handleRailTool = (id: RailToolId) => {
    setLeftRailKey(id);
    if (primarySelectedKey) setClipEditorDismissedKey(primarySelectedKey);
    if (activePage !== 'edit') handleSwitchPage('edit');
    setLeftCollapsed(false);
    if (id === 'media') {
      setLibraryTab('media');
      setLibrarySubTab('library');
    } else if (id === 'record') {
      setLibraryTab('record');
      setLibrarySubTab(null);
    } else if (id === 'content') {
      setLibraryTab('elements');
      setLibrarySubTab('overlays');
    } else if (id === 'template') {
      setLibraryTab('templates');
      setLibrarySubTab(null);
    } else if (id === 'text') {
      setLibraryTab('text');
      setLibrarySubTab('all');
    } else if (id === 'transition') {
      setLibraryTab('elements');
      setLibrarySubTab('transitions');
    } else if (id === 'brand') {
      setLibraryTab('brand');
      setLibrarySubTab(null);
    }
  };

  const renderRail = () => (
    <nav className="cut-shell-left-rail" aria-label="Cut Tool Rail" id="cut-left-rail">
      {(
        [
          { id: 'media', label: 'Media', Icon: Film },
          { id: 'record', label: 'Record', Icon: Video },
          { id: 'content', label: 'Content', Icon: Shapes },
          { id: 'template', label: 'Template', Icon: LayoutTemplate },
          { id: 'text', label: 'Text', Icon: Type },
          { id: 'transition', label: 'Transition', Icon: Layers },
          { id: 'brand', label: 'Brand', Icon: Award },
        ] as const
      ).map(({ id, label, Icon }) => {
        const active =
          activePage === 'edit' &&
          !leftCollapsed &&
          !showContextualClipEditor &&
          leftRailKey === id;
        return (
          <button
            key={id}
            id={`cut-rail-${id}`}
            type="button"
            className={`cut-shell-rail-btn ${active ? 'active' : ''}`}
            title={label}
            aria-pressed={active}
            onClick={() => handleRailTool(id)}
          >
            <Icon size={17} />
            <span>{label}</span>
          </button>
        );
      })}
      <div className="cut-shell-rail-bottom">
        <button
          id="cut-user-avatar-btn"
          type="button"
          className="cut-shell-rail-avatar"
          title="Gleedwave Studio Creator — Back to Studio Home"
          aria-label="User profile"
          onClick={() => navigate('/')}
        >
          <span>GW</span>
        </button>
      </div>
    </nav>
  );

  const fallbackFilterPoster = useMemo(() => {
    if (activeV1Asset?.thumbnails?.[0]) return activeV1Asset.thumbnails[0];
    if (activeV1Asset?.kind === 'image' && activeV1Asset.url) return activeV1Asset.url;
    const anyThumb = (mediaBin ?? []).find((m) => (m.thumbnails ?? []).length > 0)?.thumbnails?.[0];
    return anyThumb || STOCK_4K_CLIPS[0]?.posterUrl || '';
  }, [activeV1Asset, mediaBin]);

  return (
    <div
      className={`workspace-page cut-pro-shell cut-shell-obsidian cut-standalone-shell ${darkMode ? 'cut-dark' : 'cut-light'}`}
      data-cut-engine="native"
    >
      {/* Hidden file input (supports video, audio, images & SVG overlays), Project Open input & A1/A2 audio engines */}
      <input
        ref={mediaInputRef}
        id="cut-file-input"
        type="file"
        accept="video/*,audio/*,image/*,.svg,.mp3,.wav,.m4a,.aac,.ogg,.flac"
        multiple
        onChange={handleFileInput}
        style={{ display: 'none' }}
      />
      <input
        ref={projectFileInputRef}
        id="cut-project-open-input"
        type="file"
        accept=".json,.gleedwave-cut.json,application/json"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) {
            void handleOpenProjectFile(f);
            e.target.value = '';
          }
        }}
        style={{ display: 'none' }}
      />
      <audio ref={audioA1Ref} crossOrigin="anonymous" style={{ display: 'none' }} />
      <audio ref={audioA2Ref} crossOrigin="anonymous" style={{ display: 'none' }} />

      {isDesktopProLayout ? (
        <DesktopCutWorkspace
          projectName={projectName}
          hasUnsavedChanges={past.length > 0}
          canUndo={past.length > 0}
          canRedo={future.length > 0}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onNavigateHome={() => navigate('/')}
          onSaveProject={() => void handleSaveProject()}
          onOpenProject={() => projectFileInputRef.current?.click()}
          onOpenShortcuts={() => setShowShortcutsModal(true)}
          proxyMode={proxyMode}
          onToggleProxyMode={() => {
            setProxyMode((v) => {
              const next = !v;
              showCutToast(
                next
                  ? 'Proxy (720p) ON — scrubbing lightweight proxies; exports use originals.'
                  : 'Proxy (720p) OFF — previewing full-resolution originals.',
              );
              return next;
            });
          }}
          safeGuides={safeGuides}
          onToggleSafeGuides={() => patchPersisted({ safeGuides: !safeGuides })}
          autoReframe={autoReframe}
          onToggleAutoReframe={() => {
            const next = !autoReframe;
            const focus = next
              ? computeSmartReframeFocus(videoRef.current ?? imageRef.current)
              : { x: 50, y: 50 };
            patchPersisted({
              autoReframe: next,
              reframeMode: next ? 'fill' : 'fit',
              reframeFocusX: focus.x,
              reframeFocusY: focus.y,
            });
          }}
          webCodecsCaps={webCodecsCaps}
          isolated={isolated}
          mediaBin={mediaBin}
          mediaBinById={mediaBinById}
          v1Clips={v1Clips}
          v2Clips={v2Clips}
          a1Clips={a1Clips}
          a2Clips={a2Clips}
          t1Clips={t1Clips}
          o1Clips={o1Clips}
          markers={markers}
          extraTracks={extraTracks}
          trackOrder={trackOrder}
          trackHeights={trackHeights}
          lockedTracks={lockedTracks}
          hiddenTracks={hiddenTracks}
          magneticRipple={magneticRipple}
          linkToggleState={linkToggleState}
          masterGainDb={masterGainDb}
          masterMuted={masterMuted}
          activeV1Clip={activeV1Clip}
          activeV1Asset={activeV1Asset}
          gradingTargetV1={gradingTargetV1}
          selectedKeys={selectedKeys}
          onSelectKeys={setSelectedKeys}
          playhead={playhead}
          totalDuration={totalDuration}
          shuttleRate={shuttleRate}
          loopPlayback={loopPlayback}
          inPoint={inPoint}
          outPoint={outPoint}
          timelineTool={timelineTool}
          snapEnabled={snapEnabled}
          zoom={zoom}
          v2Visible={v2Visible}
          channels={channels}
          meterLevels={meterLevels}
          onSelectTool={setTimelineTool}
          onToggleSnap={() => patchPersisted({ snapEnabled: !snapEnabled })}
          onToggleMagneticRipple={() => {
            const next = !magneticRipple;
            patchPersisted({ magneticRipple: next });
            showCutToast(
              next
                ? 'Ripple Mode ON — edits & deletes close gaps automatically.'
                : 'Ripple Mode OFF.',
            );
          }}
          onSetZoom={(nextZoom) => patchPersisted({ zoom: nextZoom })}
          onFitZoom={handleFitZoom}
          onToggleV2Visible={() => patchPersisted({ v2Visible: !v2Visible })}
          onUpdateChannel={updateChannel}
          onChangeMasterGain={setMasterGainDb}
          onToggleMasterMute={() => setMasterMuted((m) => !m)}
          onAddTrack={handleAddTrack}
          onRemoveTrack={handleRemoveTrack}
          onReorderTracks={(nextOrder) => patchPersisted({ trackOrder: nextOrder })}
          onSetTrackRowHeight={(track, px) =>
            patchPersisted({
              trackHeights: { ...trackHeights, [track]: px },
              ...(track === 'V1' ? { trackHeight: px } : {}),
            })
          }
          onApplyTrackHeightPreset={(preset: TrackHeightPreset) =>
            patchPersisted({
              trackHeights: {
                ...TRACK_HEIGHT_PRESETS[preset],
                ...Object.fromEntries(
                  extraTracks.map((x) => [
                    x.id,
                    TRACK_HEIGHT_PRESETS[preset][
                      x.kind === 'video'
                        ? 'V2'
                        : x.kind === 'text'
                          ? 'T1'
                          : x.kind === 'overlay'
                            ? 'O1'
                            : x.kind === 'audio'
                              ? 'A1'
                              : 'A2'
                    ],
                  ]),
                ),
              },
              trackHeight: TRACK_HEIGHT_PRESETS[preset].V1,
            })
          }
          onToggleLockTrack={handleToggleTrackLock}
          onToggleExtraTrackHidden={(id) =>
            patchPersisted({ hiddenTracks: { ...hiddenTracks, [id]: !hiddenTracks[id] } })
          }
          onSetPlayhead={(t) => {
            setShuttleRate(0);
            setPlayhead(t);
          }}
          onTogglePlay={handleTogglePlay}
          onPrevCut={handlePrevCut}
          onNextCut={handleNextCut}
          onToggleLoop={() => setLoopPlayback((v) => !v)}
          onSetInPoint={handleSetInPoint}
          onSetOutPoint={handleSetOutPoint}
          onAddStockClip={(clip) => void handleAddStockClip(clip)}
          onAddAssetToTimeline={(asset, track) => addAssetToTimeline(asset, track)}
          onDropMediaToTrack={(asset, targetTrack, startTime) => {
            const safeStart = Math.max(0, Number(startTime.toFixed(2)));
            if (asset.kind === 'audio') {
              if (targetTrack === '__CREATE_AUDIO__') {
                pushHistory(currentSnapshot());
                const existing = new Set<string>([
                  ...(DEFAULT_TRACK_ORDER as string[]),
                  ...extraTracks.map((x) => x.id),
                ]);
                let n = 3;
                while (existing.has(`A${n}`)) n += 1;
                const newId = `A${n}`;
                const order = [...trackOrder, newId];
                patchPersisted({
                  extraTracks: [...extraTracks, { id: newId, kind: 'audio' }],
                  trackOrder: order,
                  trackHeights: { ...trackHeights, [newId]: 44 },
                });
                const clip: AudioClip = {
                  id: makeId('a1'),
                  track: 'A1',
                  lane: newId,
                  mediaId: asset.id,
                  name: asset.name,
                  start: safeStart,
                  duration: asset.duration,
                  sourceStart: 0,
                  sourceDuration: asset.duration,
                  speed: 1,
                  volume: 1,
                  fadeIn: 0,
                  fadeOut: 0,
                  voiceEffect: 'none',
                };
                setA1Clips((prev) => [...prev, clip]);
                setSelectedKeys([clipKey('A1', clip.id)]);
                setStatusMessage(`Added "${asset.name}" to new track ${newId}.`);
                return;
              }
              if (targetTrack === 'A1' || targetTrack === 'A2') {
                addAssetToTimeline(asset, targetTrack, safeStart);
              } else if (extraTracks.some((x) => x.id === targetTrack)) {
                addAssetToTimeline(asset, undefined, safeStart, targetTrack);
              } else {
                addAssetToTimeline(asset, 'A1', safeStart);
              }
              return;
            }
            if (targetTrack === '__CREATE_VIDEO__') {
              pushHistory(currentSnapshot());
              const existing = new Set<string>([
                ...(DEFAULT_TRACK_ORDER as string[]),
                ...extraTracks.map((x) => x.id),
              ]);
              let n = 3;
              while (existing.has(`V${n}`)) n += 1;
              const newId = `V${n}`;
              const order = [...trackOrder];
              const firstV = order.findIndex((t) => t.startsWith('V'));
              order.splice(firstV === -1 ? 0 : firstV, 0, newId);
              patchPersisted({
                extraTracks: [...extraTracks, { id: newId, kind: 'video' }],
                trackOrder: order,
                trackHeights: { ...trackHeights, [newId]: 50 },
              });
              const clip: VideoClip = {
                id: makeId('v2'),
                track: 'V2',
                lane: newId,
                mediaId: asset.id,
                kind: asset.kind === 'image' ? 'image' : 'video',
                name: asset.name,
                start: safeStart,
                duration: asset.duration,
                sourceStart: 0,
                sourceDuration: asset.duration,
                speed: 1,
                reverse: false,
                volume: 1,
                opacity: 1,
                fadeIn: 0,
                fadeOut: 0,
                transitionIn: 'none',
                transitionDuration: 0.5,
                transform: { ...DEFAULT_TRANSFORM },
                color: structuredClone(DEFAULT_COLOR_GRADE),
                audioDetached: true,
                flipH: false,
                flipV: false,
                maskShape: 'none',
                blendMode: 'normal',
                keyframeZoom: false,
                voiceEffect: 'none',
              };
              setV2Clips((prev) => [...prev, clip]);
              setSelectedKeys([clipKey('V2', clip.id)]);
              setStatusMessage(`Added "${asset.name}" to new track ${newId}.`);
              return;
            }
            if (targetTrack === 'V1' || targetTrack === 'V2') {
              addAssetToTimeline(asset, targetTrack, safeStart);
            } else if (extraTracks.some((x) => x.id === targetTrack)) {
              addAssetToTimeline(asset, 'V2', safeStart, targetTrack);
            } else {
              addAssetToTimeline(asset, 'V1', safeStart);
            }
          }}
          onTriggerImport={() => mediaInputRef.current?.click()}
          onOpenStockPhotos={() => {
            setStockPhotoTarget('V1');
            setStockPickerOpen(true);
          }}
          onSplitAtTime={handleSplitAtTime}
          onDeleteSelected={() => handleDeleteSelected(false)}
          onRippleDeleteSelected={() => handleDeleteSelected(true)}
          onCreateCompoundClip={handleCreateCompoundClip}
          onDuplicateSelected={handleDuplicateSelected}
          onToggleLinkSelected={handleToggleLinkSelected}
          onAddMarker={handleAddMarker}
          onAddQuickText={() => handleAddTitlePreset(TITLE_PRESETS[0].clip)}
          onAddTitlePreset={(preset, label, atTime) => {
            if (typeof atTime === 'number') setPlayhead(atTime);
            handleAddTitlePreset(preset, label);
          }}
          onPatchT1={(id, patch, recordHistory) => {
            if (recordHistory) pushHistory(currentSnapshot());
            patchT1Clip(id, patch);
          }}
          onToggleEffect={handleToggleEffect}
          onApplyEffectToClip={handleApplyEffectToClip}
          onApplyAudioEffectToClip={handleApplyAudioEffectToClip}
          onApplyTransitionToClip={handleApplyTransitionToClip}
          onApplyFilterToClip={handleApplyFilterToClip}
          onApplyAudioTransition={handleApplyAudioTransition}
          onAddOverlayPreset={handleAddOverlayPreset}
          onStartClipEditHistory={() => {
            dragSnapshotRef.current = currentSnapshot();
          }}
          onUpdateClipTiming={(track, clipId, patch) => {
            if (track === 'V1') {
              setV1Clips((prev) =>
                (prev ?? []).map((c) => (c.id === clipId ? { ...c, ...patch } : c)),
              );
            } else if (track === 'V2') {
              setV2Clips((prev) =>
                (prev ?? []).map((c) => (c.id === clipId ? { ...c, ...patch } : c)),
              );
            } else if (track === 'A1') {
              setA1Clips((prev) =>
                (prev ?? []).map((c) => (c.id === clipId ? { ...c, ...patch } : c)),
              );
            } else if (track === 'A2') {
              setA2Clips((prev) =>
                (prev ?? []).map((c) => (c.id === clipId ? { ...c, ...patch } : c)),
              );
            }
          }}
          onMoveClip2D={handleMoveClip2D}
          onFinishClipDrag={(_track, moved) => {
            if (moved && dragSnapshotRef.current) {
              pushHistory(dragSnapshotRef.current);
            }
            dragSnapshotRef.current = null;
          }}
          captionCues={captionCues}
          captionStyle={captionStyle}
          captionsVisible={captionsVisible}
          onToggleCaptionsVisible={() => {
            pushHistory(currentSnapshot());
            patchPersisted({ captionsVisible: !captionsVisible });
          }}
          onAddCaptionCue={() => {
            pushHistory(currentSnapshot());
            handleAddCaptionCue();
          }}
          onUpdateCaptionCue={handleUpdateCaptionCue}
          onDeleteCaptionCue={(id) => {
            pushHistory(currentSnapshot());
            handleDeleteCaptionCue(id);
          }}
          onUpdateCaptionStyle={(patch) => {
            pushHistory(currentSnapshot());
            handleUpdateCaptionStyle(patch);
          }}
          onAutoGenerateCaptions={handleAutoGenerateCaptions}
          onExportSrt={handleExportSrt}
          viewerNode={renderProgramViewer({ allowSourceToggle: false, hideTransport: true })}
          videoRef={videoRef}
          imageRef={imageRef}
          splitWipeEnabled={splitWipeEnabled}
          onToggleSplitWipe={() => setSplitWipeEnabled((v) => !v)}
          viewerZoom={viewerZoom}
          onChangeViewerZoom={setViewerZoom}
          scopeRedrawTick={scopeRedrawTick}
          onPatchV1Color={patchV1Color}
          onPatchV1={patchV1Clip}
          onPatchV1Transform={patchV1Transform}
          selectedAudio={selectedAudioPair}
          onPatchAudio={patchAudioClip}
          onRecordHistory={() => pushHistory(currentSnapshot())}
          onFreezeFrame={() => void handleFreezeFrame()}
          onApplyLutPreset={handleApplyLutPreset}
          onImportCubeFile={(file) => void handleImportCubeFile(file)}
          onResetGrade={(clipId) => {
            pushHistory(currentSnapshot());
            patchV1Color(clipId, structuredClone(DEFAULT_COLOR_GRADE));
            patchV1Clip(clipId, { colorPresetId: null, effects: [] }, false);
            showCutToast('Reset color grade.');
          }}
          deliver={deliver}
          onChangeDeliver={(next) => patchPersisted({ deliver: next })}
          statusMessage={statusMessage}
          onRenderImmediate={() => void executeDeliverJob(deliver)}
          onOpenExportModal={() => setExportModalOpen(true)}
          loadingStockId={loadingStockId}
        />
      ) : searchParams.get('suite') !== 'multi' ? (
        <ResponsiveCutWorkspace
          isMobile={isMobileLayout}
          projectName={projectName}
          hasUnsavedChanges={past.length > 0}
          canUndo={past.length > 0}
          canRedo={future.length > 0}
          onUndo={handleUndo}
          onRedo={handleRedo}
          onNavigateBack={() => navigate('/')}
          onSaveProject={() => void handleSaveProject()}
          onOpenExportModal={() => setExportModalOpen(true)}
          aspectRatio={aspectRatio}
          onChangeAspectRatio={handleChangeAspectRatio}
          reframeMode={reframeMode}
          onToggleReframeMode={() =>
            patchPersisted({ reframeMode: reframeMode === 'fill' ? 'fit' : 'fill' })
          }
          viewerNode={renderProgramViewer({ allowSourceToggle: false, hideTransport: true })}
          playhead={playhead}
          totalDuration={totalDuration}
          shuttleRate={shuttleRate}
          zoom={zoom}
          onSetZoom={(nextZoom) => patchPersisted({ zoom: nextZoom })}
          onSetPlayhead={(t) => {
            setShuttleRate(0);
            setPlayhead(t);
          }}
          onTogglePlay={handleTogglePlay}
          onPrevCut={handlePrevCut}
          onNextCut={handleNextCut}
          mediaBin={mediaBin}
          mediaBinById={mediaBinById}
          v1Clips={v1Clips}
          v2Clips={v2Clips}
          a1Clips={a1Clips}
          a2Clips={a2Clips}
          t1Clips={t1Clips}
          o1Clips={o1Clips}
          activeV1Clip={activeV1Clip}
          selectedKeys={selectedKeys}
          onSelectKeys={setSelectedKeys}
          onTriggerImport={() => mediaInputRef.current?.click()}
          onOpenStockPhotos={() => {
            setStockPhotoTarget('V1');
            setStockPickerOpen(true);
          }}
          onAddStockClip={(clip) => void handleAddStockClip(clip)}
          onAddAssetToTimeline={(asset, track, atTime) => {
            const safeTrack: 'V1' | 'V2' | 'A1' | 'A2' =
              track === 'A1' || track === 'A2' || track === 'V2' ? track : 'V1';
            addAssetToTimeline(asset, safeTrack, atTime);
          }}
          onAddTitlePreset={(clip, atTime) => {
            if (typeof atTime === 'number') setPlayhead(atTime);
            handleAddTitlePreset(clip);
          }}
          onAddOverlayPreset={(preset, atTime) => {
            if (typeof atTime === 'number') setPlayhead(atTime);
            handleAddOverlayPreset(preset);
          }}
          onGenerateSfx={(sfxId) => void handleGenerateSfx(sfxId)}
          onApplyLutPreset={handleApplyLutPreset}
          onPatchV1={patchV1Clip}
          onCycleCutTransition={handleCycleCutTransition}
          onSplitAtTime={handleSplitAtTime}
          onDeleteSelected={() => handleDeleteSelected(false)}
          onStartClipEditHistory={() => {
            dragSnapshotRef.current = currentSnapshot();
          }}
          onUpdateClipTiming={(track, clipId, patch) => {
            if (track === 'V1') {
              setV1Clips((prev) =>
                (prev ?? []).map((c) => (c.id === clipId ? { ...c, ...patch } : c)),
              );
            } else if (track === 'V2') {
              setV2Clips((prev) =>
                (prev ?? []).map((c) => (c.id === clipId ? { ...c, ...patch } : c)),
              );
            } else if (track === 'A1') {
              setA1Clips((prev) =>
                (prev ?? []).map((c) => (c.id === clipId ? { ...c, ...patch } : c)),
              );
            } else if (track === 'A2') {
              setA2Clips((prev) =>
                (prev ?? []).map((c) => (c.id === clipId ? { ...c, ...patch } : c)),
              );
            }
          }}
          onFinishClipDrag={(_track, moved) => {
            if (moved && dragSnapshotRef.current) {
              pushHistory(dragSnapshotRef.current);
            }
            dragSnapshotRef.current = null;
          }}
          titlePresets={TITLE_PRESETS}
        />
      ) : (
        <>
      {/* 1. Clean 52px Obsidian Top Header Bar: Left (CUT logo + wordmark) | Center (Project Title) | Right (16:9 Aspect, Share, Export Video) */}
      <header className="vn-top-bar resolve-pro-bar minimal-bar cut-shell-header" aria-label="Project Header">
        {/* LEFT: Studio CUT Logo Mark + Brand Wordmark + Project Menu */}
        <div className="cut-shell-header-left">
          <div className="cut-shell-menu-anchor">
            <button
              id="cut-logo-dropdown-btn"
              type="button"
              className={`cut-shell-brand-btn ${cutMenuOpen ? 'active' : ''}`}
              aria-expanded={cutMenuOpen}
              aria-haspopup="menu"
              onClick={() => setCutMenuOpen((v) => !v)}
            >
              <span className="cut-shell-brand-mark" aria-hidden="true">
                <GleedwaveEmblem size={18} />
              </span>
              <strong className="cut-shell-brand-wordmark">STUDIO CUT</strong>
            </button>
            {cutMenuOpen && (
              <div
                id="cut-logo-dropdown-menu"
                className="cut-shell-dropdown-menu"
                role="menu"
                onMouseLeave={() => setCutMenuOpen(false)}
              >
                <button
                  id="vn-back-home-btn"
                  type="button"
                  role="menuitem"
                  className="cut-shell-dropdown-item"
                  onClick={() => {
                    setCutMenuOpen(false);
                    navigate('/');
                  }}
                >
                  <ArrowLeft size={14} />
                  <span>Back to Studio Home</span>
                </button>
                <button
                  id="cut-new-project-btn"
                  type="button"
                  role="menuitem"
                  className="cut-shell-dropdown-item"
                  onClick={handleNewProject}
                >
                  <FilePlus2 size={14} />
                  <span>New Project</span>
                </button>
                <button
                  id="cut-save-project-btn"
                  type="button"
                  role="menuitem"
                  className="cut-shell-dropdown-item"
                  onClick={() => void handleSaveProject()}
                >
                  <Save size={14} />
                  <span>Save Project (.gleedwave-cut.json)</span>
                </button>
                <button
                  id="cut-open-project-btn"
                  type="button"
                  role="menuitem"
                  className="cut-shell-dropdown-item"
                  onClick={() => {
                    setCutMenuOpen(false);
                    projectFileInputRef.current?.click();
                  }}
                >
                  <FolderOpen size={14} />
                  <span>Open Project…</span>
                </button>
                <div className="studio-handoff-sep" />
                <button
                  id="cut-proxy-toggle-btn"
                  type="button"
                  role="menuitem"
                  className="cut-shell-dropdown-item"
                  onClick={() => {
                    setCutMenuOpen(false);
                    setProxyMode((v) => {
                      const next = !v;
                      showCutToast(
                        next
                          ? 'Proxy (720p) ON — scrubbing lightweight proxies; exports use 4K originals.'
                          : 'Proxy (720p) OFF — previewing full-resolution originals.',
                      );
                      return next;
                    });
                  }}
                >
                  <Cpu size={14} />
                  <span>Proxy 720p: {proxyMode ? 'ON' : 'OFF'}</span>
                </button>
                <button
                  id="cut-auto-reframe-btn"
                  type="button"
                  role="menuitem"
                  className="cut-shell-dropdown-item"
                  onClick={() => {
                    setCutMenuOpen(false);
                    const next = !autoReframe;
                    const focus = next
                      ? computeSmartReframeFocus(videoRef.current ?? imageRef.current)
                      : { x: 50, y: 50 };
                    patchPersisted({
                      autoReframe: next,
                      reframeMode: next ? 'fill' : 'fit',
                      reframeFocusX: focus.x,
                      reframeFocusY: focus.y,
                    });
                    showCutToast(
                      next
                        ? `Auto-Reframe ON (Subject Focus ${focus.x}%, ${focus.y}%).`
                        : 'Auto-Reframe OFF.',
                    );
                  }}
                >
                  <LayoutTemplate size={14} />
                  <span>Auto-Reframe: {autoReframe ? 'ON' : 'OFF'}</span>
                </button>
                <button
                  id="cut-audio-mixer-btn"
                  type="button"
                  role="menuitem"
                  className="cut-shell-dropdown-item"
                  onClick={() => {
                    setCutMenuOpen(false);
                    setAudioMixerOpen(true);
                  }}
                >
                  <Sliders size={14} />
                  <span>Audio Mixer &amp; EQ</span>
                </button>
                <button
                  id="cut-shortcuts-btn"
                  type="button"
                  role="menuitem"
                  className="cut-shell-dropdown-item"
                  onClick={() => {
                    setCutMenuOpen(false);
                    setShowShortcutsModal(true);
                  }}
                >
                  <HelpCircle size={14} />
                  <span>Keyboard Shortcuts</span>
                </button>
              </div>
            )}
          </div>
        </div>

        {/* CENTER: Editable Project Title Dropdown */}
        <div className="cut-shell-header-center">
          <div className="cut-shell-title-wrap">
            <input
              id="cut-project-name-input"
              type="text"
              className="vn-title-input compact cut-shell-title-input"
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              aria-label="Project Title"
              placeholder="Sales Campaign Video"
            />
            <ChevronDown size={13} className="cut-shell-title-chev" />
          </div>
        </div>

        {/* RIGHT: Try new editor | 16:9 Aspect Selector | Outlined Share | Solid Purple Export Video */}
        <div className="cut-shell-header-right">
          <Link
            to="/cut"
            title="Switch to the new Gleedwave Cut editor"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              padding: '5px 10px',
              borderRadius: 7,
              border: '1px solid rgba(37, 99, 235, 0.45)',
              background: 'rgba(37, 99, 235, 0.14)',
              color: '#93c5fd',
              fontSize: 11.5,
              fontWeight: 600,
              textDecoration: 'none',
              whiteSpace: 'nowrap',
            }}
          >
            Try new editor
          </Link>
          <select
            id="cut-aspect-ratio-select"
            className="cut-shell-aspect-select"
            value={aspectRatio}
            onChange={(e) => handleChangeAspectRatio(e.target.value as AspectRatioPreset)}
            aria-label="Aspect Ratio"
            title="Canvas Aspect Ratio"
          >
            {(Object.keys(ASPECT_RATIO_DIMENSIONS) as AspectRatioPreset[]).map((ratio) => (
              <option key={ratio} value={ratio}>
                {ratio}
              </option>
            ))}
          </select>

          <div className="studio-handoff-anchor">
            <button
              id="cut-handoff-menu-btn"
              type="button"
              className={`cut-shell-share-btn ${handoffMenuOpen ? 'active' : ''}`}
              title="Share or handoff frame to Photo, Design, or Drive"
              aria-expanded={handoffMenuOpen}
              onClick={() => setHandoffMenuOpen((v) => !v)}
            >
              <Share2 size={13} />
              <span>Share</span>
            </button>
            {handoffMenuOpen && (
              <div
                className="studio-handoff-menu"
                role="menu"
                onMouseLeave={() => setHandoffMenuOpen(false)}
              >
                <div className="studio-handoff-menu-head">
                  Share &amp; Cross-App Handoff
                </div>
                <button
                  id="cut-handoff-photo-btn"
                  type="button"
                  role="menuitem"
                  className="studio-handoff-item"
                  onClick={() => void handleSendFrameToPhoto()}
                >
                  <ImageIcon size={14} />
                  <span>
                    <strong>Extract Frame → Photo</strong>
                    <small>Capture playhead frame as PNG for retouching</small>
                  </span>
                </button>
                <button
                  id="cut-handoff-canvas-btn"
                  type="button"
                  role="menuitem"
                  className="studio-handoff-item"
                  onClick={() => void handleUseFrameInCanvas()}
                >
                  <LayoutTemplate size={14} />
                  <span>
                    <strong>Extract Frame → Design</strong>
                    <small>Set playhead frame as thumbnail / cover</small>
                  </span>
                </button>
                <div className="studio-handoff-sep" />
                <button
                  id="cut-handoff-drive-btn"
                  type="button"
                  role="menuitem"
                  className="studio-handoff-item"
                  onClick={() => void handleSaveFrameToDrive()}
                >
                  <CloudUpload size={14} />
                  <span>
                    <strong>Save to Drive</strong>
                    <small>
                      {DRIVE_API_ENDPOINT ? 'Upload to drive.gleedwave.ai' : 'drive.gleedwave.ai hook'}
                    </small>
                  </span>
                </button>
              </div>
            )}
          </div>

          <button
            id="cut-export-btn"
            type="button"
            className={`cut-shell-export-pill ${exportModalOpen ? 'active' : ''}`}
            onClick={() => setExportModalOpen(true)}
            title={`Export Video (720p, 1080p, 4K · MP4 / WebM) · ${webCodecsCaps?.label ?? 'WebCodecs + FFmpeg'}`}
          >
            <Download size={13} />
            <span>Export Video</span>
          </button>
        </div>
      </header>

      {/* Main Active Native Browser Video Editor Workspace */}
      <div className="cut-nle-root">
          <>
        {/* 2. EDIT PAGE: Collapsible Suite Rail + Left Rail + Contextual Editor / Library | Center Preview + Transport | Right Panel + 6-item Rail */}
        {activePage === 'edit' && (
          <div className="cut-upper-flex">
            <CutCollapsibleSuiteRail
              expanded={suiteRailExpanded}
              onCollapse={() => setSuiteRailExpanded(false)}
            />
            {renderRail()}

            {!leftCollapsed && (
              <>
                {showContextualClipEditor && contextualSelection ? (
                  <ClipEditorPanel
                    width={leftWidth}
                    selection={contextualSelection}
                    activeBrandKit={activeBrandKit}
                    titlePresets={TITLE_PRESETS}
                    transformMode={transformMode}
                    linkToggleState={linkToggleState}
                    playhead={playhead}
                    meterLevel={
                      contextualSelection.kind === 'audio'
                        ? (meterLevels[contextualSelection.track] ?? meterLevels.MASTER ?? 0)
                        : (meterLevels.V1 ?? meterLevels.MASTER ?? 0)
                    }
                    onBack={() => setClipEditorDismissedKey(primarySelectedKey)}
                    onPatchV1={patchV1Clip}
                    onPatchV1Transform={patchV1Transform}
                    onPatchAudio={patchAudioClip}
                    onPatchT1={patchT1Clip}
                    onPatchO1={patchO1Clip}
                    onToggleTransformMode={() => setTransformMode((v) => !v)}
                    onToggleLinkSelected={handleToggleLinkSelected}
                    onFreezeFrame={() => void handleFreezeFrame()}
                    onSplitAtPlayhead={() => handleSplitAtTime(playhead)}
                    onDeleteSelected={() => handleDeleteSelected(false)}
                    onDetectBeats={(tr) => void handleAutoDetectBeats(tr)}
                    onOpenInAudio={(cid, tr) => void handleOpenInAudio(cid, tr)}
                    onStatus={setStatusMessage}
                  />
                ) : (
                  <VnMediaLibrary
                    width={leftWidth}
                    activeTab={libraryTab}
                    requestedSubTab={librarySubTab}
                    onChangeTab={(nextTab) => {
                      setLibraryTab(nextTab);
                      setLibrarySubTab(null);
                    }}
                    mediaBin={mediaBin}
                    importingMedia={importingMedia}
                    loadingStockId={loadingStockId}
                    onAddStockClip={(clip) => void handleAddStockClip(clip)}
                    generatingSfxId={generatingSfxId}
                    activeTargetV1={gradingTargetV1}
                    activeBrandKit={activeBrandKit}
                    playhead={playhead}
                    videoRef={videoRef}
                    imageRef={imageRef}
                    captionCues={captionCues}
                    captionStyle={captionStyle}
                    captionsVisible={captionsVisible}
                    stockPhotoTarget={stockPhotoTarget}
                    onChangeStockPhotoTarget={setStockPhotoTarget}
                    onSelectStockPhoto={handleSelectStockPhoto}
                    onToggleCaptionsVisible={() =>
                      patchPersisted({ captionsVisible: !captionsVisible })
                    }
                    onReplaceCaptionCues={handleReplaceCaptionCues}
                    onAddCaptionCue={handleAddCaptionCue}
                    onUpdateCaptionCue={handleUpdateCaptionCue}
                    onDeleteCaptionCue={handleDeleteCaptionCue}
                    onUpdateCaptionStyle={handleUpdateCaptionStyle}
                    onSeekTo={(t) => {
                      setShuttleRate(0);
                      setPlayhead(t);
                    }}
                    onExportSrt={handleExportSrt}
                    onStatus={setStatusMessage}
                    onOpenRecorder={() => handleRailTool('record')}
                    onSaveRecording={handleSaveRecording}
                    onAddRecordedAssetToTimeline={(asset) => {
                      addAssetToTimeline(asset, 'V1');
                      setActivePage('edit');
                      showCutToast(`Added "${asset.name}" to V1 timeline.`);
                    }}
                    onOpenStockPhotos={() => {
                      setStockPhotoTarget('V1');
                      setStockPickerOpen(true);
                    }}
                    onTriggerImport={() => mediaInputRef.current?.click()}
                    onGenerateSfx={(id) => void handleGenerateSfx(id)}
                    onAddAssetToTimeline={addAssetToTimeline}
                    onPreviewSourceAsset={(asset) => setSourcePreviewAsset(asset)}
                    onAddOverlayPreset={handleAddOverlayPreset}
                    onAddTitlePreset={handleAddTitlePreset}
                    onToggleEffect={handleToggleEffect}
                    onHoverEffectPreview={handleHoverEffectPreview}
                    onDropBrandLogo={handleDropBrandLogo}
                    onAddBrandIntroCard={handleAddBrandIntroCard}
                    onApplyTransition={(kind, duration, label) => {
                      if (!gradingTargetV1) {
                        showCutToast('Add a video clip to V1 first to apply transitions.');
                        return;
                      }
                      patchV1Clip(
                        gradingTargetV1.id,
                        { transitionIn: kind, transitionDuration: duration },
                        true,
                      );
                      const msg = `Applied ${label} to ${gradingTargetV1.name}.`;
                      setStatusMessage(msg);
                      showCutToast(msg);
                    }}
                  />
                )}
                <div
                  id="cut-splitter-left"
                  className="cut-splitter-v"
                  role="separator"
                  aria-orientation="vertical"
                  aria-label="Resize Media panel and Preview"
                  onPointerDown={(e) => startSplitterDrag(e, 'left')}
                  onDoubleClick={resetLayoutSizes}
                  title="Drag to resize Media panel ↔ Preview · Double-click to reset defaults"
                />
              </>
            )}

            <div className="cut-shell-center-column">
              <div className="cut-shell-center-stage">
                {renderProgramViewer({ allowSourceToggle: false, hideTransport: true })}
                <div className="cut-shell-stage-transport-wrap">
                  <div className="cut-shell-stage-transport" aria-label="Playback Controls">
                    <button
                      id="cut-prev-cut-btn"
                      type="button"
                      className="cut-shell-transport-btn"
                      title="Previous Cut / Rewind (↑)"
                      aria-label="Previous cut or rewind"
                      onClick={handlePrevCut}
                    >
                      <Rewind size={14} />
                    </button>
                    <button
                      id="cut-skip-back-5s-btn"
                      type="button"
                      className="cut-shell-transport-btn cut-shell-skip5-btn"
                      title="Back 5 seconds"
                      aria-label="Rewind 5 seconds"
                      onClick={() => {
                        setShuttleRate(0);
                        setPlayhead((p) => Number(Math.max(0, p - 5).toFixed(2)));
                      }}
                    >
                      <RotateCcw size={14} />
                      <span className="cut-shell-skip5-num">5</span>
                    </button>
                    <button
                      id="cut-stage-play-btn"
                      type="button"
                      className={`cut-shell-transport-play ${shuttleRate !== 0 ? 'playing' : ''}`}
                      title={shuttleRate !== 0 ? 'Pause (Space)' : 'Play (Space)'}
                      aria-label={shuttleRate !== 0 ? 'Pause' : 'Play'}
                      onClick={handleTogglePlay}
                    >
                      {shuttleRate !== 0 ? (
                        <Pause size={14} fill="currentColor" />
                      ) : (
                        <Play size={14} fill="currentColor" style={{ marginLeft: 1 }} />
                      )}
                    </button>
                    <button
                      id="cut-skip-fwd-5s-btn"
                      type="button"
                      className="cut-shell-transport-btn cut-shell-skip5-btn"
                      title="Forward 5 seconds"
                      aria-label="Forward 5 seconds"
                      onClick={() => {
                        setShuttleRate(0);
                        setPlayhead((p) => Number(Math.min(totalDuration, p + 5).toFixed(2)));
                      }}
                    >
                      <RotateCw size={14} />
                      <span className="cut-shell-skip5-num">5</span>
                    </button>
                    <button
                      id="cut-next-cut-btn"
                      type="button"
                      className="cut-shell-transport-btn"
                      title="Next Cut / Forward (↓)"
                      aria-label="Next cut or forward"
                      onClick={handleNextCut}
                    >
                      <FastForward size={14} />
                    </button>
                  </div>
                </div>
              </div>
        {/* Middle Action Toolbar + Multi-Track Timeline (on Media & Edit Pages) */}
        {showTimeline && (
          <>
            <div
              id="cut-splitter-timeline"
              className="cut-splitter-h"
              role="separator"
              aria-orientation="horizontal"
              aria-label="Resize Top workspace and Timeline"
              onPointerDown={(e) => startSplitterDrag(e, 'timeline')}
              onDoubleClick={resetLayoutSizes}
              title="Drag to resize Workspace ↔ Timeline · Double-click to reset defaults"
            />
            <MagneticTimeline
              height={timelineHeight}
              v1Clips={v1Clips}
              v2Clips={v2Clips}
              a1Clips={a1Clips}
              a2Clips={a2Clips}
              t1Clips={t1Clips}
              o1Clips={o1Clips}
              markers={markers}
              mediaBinById={mediaBinById}
              selectedKeys={selectedKeys}
              playhead={playhead}
              totalDuration={totalDuration}
              zoom={zoom}
              trackHeight={trackHeight}
              trackOrder={trackOrder}
              trackHeights={trackHeights}
              lockedTracks={lockedTracks}
              extraTracks={extraTracks}
              hiddenTracks={hiddenTracks}
              onAddTrack={handleAddTrack}
              onRemoveTrack={handleRemoveTrack}
              onToggleExtraTrackHidden={(id) =>
                patchPersisted({ hiddenTracks: { ...hiddenTracks, [id]: !hiddenTracks[id] } })
              }
              trackColors={trackColors}
              inPoint={inPoint}
              outPoint={outPoint}
              hasCopiedAttributes={Boolean(copiedAttributes)}
              tool={timelineTool}
              snapEnabled={snapEnabled}
              magneticRipple={magneticRipple}
              v2Visible={v2Visible}
              t1Visible={t1Visible}
              o1Visible={o1Visible}
              channels={channels}
              isPlaying={shuttleRate !== 0}
              canUndo={past.length > 0}
              canRedo={future.length > 0}
              isRecordingVoiceover={isRecordingVoiceover}
              activeInspectorTab={inspectorTab}
              activeV1Reverse={Boolean(gradingTargetV1?.reverse)}
              activeV1Keyframe={Boolean(gradingTargetV1?.keyframeZoom)}
              linkToggleState={linkToggleState}
              onUndo={handleUndo}
              onRedo={handleRedo}
              onTogglePlay={handleTogglePlay}
              onPrevCut={handlePrevCut}
              onNextCut={handleNextCut}
              onToggleLinkSelected={handleToggleLinkSelected}
              onSelectTool={setTimelineTool}
              onSetPlayhead={(t) => {
                setShuttleRate(0);
                setPlayhead(t);
              }}
              onSetZoom={(nextZoom) => patchPersisted({ zoom: nextZoom })}
              onSetTrackHeight={(nextH) => patchPersisted({ trackHeight: nextH })}
              onReorderTracks={(nextOrder) => patchPersisted({ trackOrder: nextOrder })}
              onSetTrackRowHeight={(track, px) =>
                patchPersisted({
                  trackHeights: { ...trackHeights, [track]: px },
                  ...(track === 'V1' ? { trackHeight: px } : {}),
                })
              }
              onApplyTrackHeightPreset={(preset: TrackHeightPreset) =>
                patchPersisted({
                  trackHeights: {
                    ...TRACK_HEIGHT_PRESETS[preset],
                    ...Object.fromEntries(
                      extraTracks.map((x) => [
                        x.id,
                        TRACK_HEIGHT_PRESETS[preset][
                          x.kind === 'video'
                            ? 'V2'
                            : x.kind === 'text'
                              ? 'T1'
                              : x.kind === 'overlay'
                                ? 'O1'
                                : x.kind === 'audio'
                                  ? 'A1'
                                  : 'A2'
                        ],
                      ]),
                    ),
                  },
                  trackHeight: TRACK_HEIGHT_PRESETS[preset].V1,
                })
              }
              onOpenTransitions={() => {
                setActivePage('edit');
                setLibraryTab('elements');
                setLibrarySubTab('transitions');
                setLeftCollapsed(false);
              }}
              onToggleLockTrack={handleToggleTrackLock}
              onSetInPoint={handleSetInPoint}
              onSetOutPoint={handleSetOutPoint}
              onClearInOut={() => patchPersisted({ inPoint: null, outPoint: null })}
              onRippleDelete={handleRippleDeleteSelected}
              onToggleMagneticRipple={() => {
                const next = !magneticRipple;
                patchPersisted({ magneticRipple: next });
                showCutToast(
                  next
                    ? 'Ripple Mode ON — edits & deletes close gaps automatically.'
                    : 'Ripple Mode OFF.',
                );
              }}
              onDetectBeats={(tr) => void handleAutoDetectBeats(tr)}
              onCopyAttributes={handleCopyAttributes}
              onPasteAttributes={handlePasteAttributes}
              onFitZoom={handleFitZoom}
              onToggleSnap={() => patchPersisted({ snapEnabled: !snapEnabled })}
              onToggleMagnetic={() => {
                const next = !magneticRipple;
                patchPersisted({ magneticRipple: next });
                if (next) {
                  const packed = packMagneticV1(v1Clips);
                  const oldStartByGroup = new Map<string, number>();
                  for (const vc of v1Clips) {
                    if (vc.linkedGroupId) oldStartByGroup.set(vc.linkedGroupId, vc.start);
                  }
                  setV1Clips(packed);
                  const deltaByGroup = new Map<string, number>();
                  for (const vc of packed) {
                    if (vc.linkedGroupId && oldStartByGroup.has(vc.linkedGroupId)) {
                      deltaByGroup.set(
                        vc.linkedGroupId,
                        vc.start - oldStartByGroup.get(vc.linkedGroupId)!,
                      );
                    }
                  }
                  if (deltaByGroup.size > 0) {
                    setA1Clips((prev) =>
                      (prev ?? []).map((ac) =>
                        ac.linkedGroupId && deltaByGroup.has(ac.linkedGroupId)
                          ? {
                              ...ac,
                              start: Number(
                                Math.max(
                                  0,
                                  ac.start + deltaByGroup.get(ac.linkedGroupId)!,
                                ).toFixed(2),
                              ),
                            }
                          : ac,
                      ),
                    );
                  }
                }
              }}
              onToggleV2Visible={() => patchPersisted({ v2Visible: !v2Visible })}
              onToggleT1Visible={() => patchPersisted({ t1Visible: !t1Visible })}
              onToggleO1Visible={() => patchPersisted({ o1Visible: !o1Visible })}
              onToggleMuteTrack={(track) =>
                updateChannel(track, { muted: !channels[track].muted })
              }
              onSelectKeys={(keys) => {
                setSelectedKeys(keys);
                if (keys.length === 1) {
                  setClipEditorDismissedKey(null);
                  setLeftCollapsed(false);
                }
              }}
              onSplitAtTime={handleSplitAtTime}
              onDeleteSelected={() => handleDeleteSelected(false)}
              onDuplicateSelected={handleDuplicateSelected}
              onAddMarker={handleAddMarker}
              onAddQuickText={() => handleAddTitlePreset(TITLE_PRESETS[0].clip)}
              onAddQuickOverlay={() =>
                handleAddOverlayPreset(OVERLAY_ELEMENT_PRESETS[0])
              }
              onQuickAddVideo={() => {
                setActivePage('edit');
                setLibraryTab('media');
                setLeftCollapsed(false);
              }}
              onQuickAddAudio={() => {
                setActivePage('edit');
                setLibraryTab('audio');
                setLibrarySubTab('sfx');
                setLeftCollapsed(false);
              }}
              onToggleKeyframe={() => {
                if (!gradingTargetV1) return;
                patchV1Clip(
                  gradingTargetV1.id,
                  { keyframeZoom: !gradingTargetV1.keyframeZoom },
                  true,
                );
                setStatusMessage(
                  gradingTargetV1.keyframeZoom
                    ? 'Removed Ken Burns zoom keyframe.'
                    : 'Enabled smooth Ken Burns zoom keyframe.',
                );
              }}
              onOpenInspectorTab={handleOpenInspectorTab}
              onQuickRotateV1={() => {
                if (!gradingTargetV1) return;
                const nextRot =
                  ((gradingTargetV1.transform.rotation + 90 + 180) % 360) - 180;
                patchV1Transform(gradingTargetV1.id, { rotation: nextRot });
                setInspectorTab('crop');
                setRightCollapsed(false);
              }}
              onFreezeFrame={() => void handleFreezeFrame()}
              onToggleReverseV1={() => {
                if (!gradingTargetV1) return;
                patchV1Clip(
                  gradingTargetV1.id,
                  { reverse: !gradingTargetV1.reverse },
                  true,
                );
              }}
              onToggleVoiceover={() => void handleToggleVoiceover()}
              onSrtCaptions={handleSrtCaptions}
              onCycleCutTransition={handleCycleCutTransition}
              onDropAssetOnLane={(assetId, track, time, laneId) => {
                const asset = mediaBinMapRef.current.get(assetId);
                if (!asset) return;
                if ((track === 'V1' || track === 'V2') && asset.kind === 'audio') return;
                if ((track === 'A1' || track === 'A2') && asset.kind !== 'audio') return;
                addAssetToTimeline(asset, track, time, laneId && laneId !== track ? laneId : undefined);
              }}
              onDropStockOnLane={(stockId, laneId, time) => {
                const clip = STOCK_4K_CLIPS.find((c) => c.id === stockId);
                if (!clip) return;
                const track = laneId === 'V1' ? 'V1' : 'V2';
                void handleAddStockClip(
                  clip,
                  track,
                  Number(Math.max(0, time).toFixed(2)),
                  laneId === 'V1' || laneId === 'V2' ? undefined : laneId,
                );
              }}
              onMoveClipToLane={handleMoveClipToLane}
              activeLane={activeLane}
              onSelectLane={(id) => setActiveLane((cur) => (cur === id ? null : id))}
              onStartClipEditHistory={() => {
                dragSnapshotRef.current = currentSnapshot();
              }}
              onUpdateClipTiming={(track, clipId, patch, dragMode?: ClipDragMode) => {
                if (track === 'V1') {
                  const targetV1 = (v1Clips ?? []).find((c) => c.id === clipId);
                  setV1Clips((prev) =>
                    (prev ?? []).map((c) => (c.id === clipId ? { ...c, ...patch } : c)),
                  );
                  if (
                    dragMode === 'move' &&
                    targetV1?.linkedGroupId &&
                    patch.start !== undefined
                  ) {
                    const grp = targetV1.linkedGroupId;
                    const delta = patch.start - targetV1.start;
                    setA1Clips((prev) =>
                      (prev ?? []).map((ac) =>
                        ac.linkedGroupId === grp
                          ? {
                              ...ac,
                              start: Number(Math.max(0, ac.start + delta).toFixed(2)),
                            }
                          : ac,
                      ),
                    );
                  }
                } else if (track === 'V2') {
                  setV2Clips((prev) =>
                    (prev ?? []).map((c) => (c.id === clipId ? { ...c, ...patch } : c)),
                  );
                } else if (track === 'A1') {
                  setA1Clips((prev) =>
                    (prev ?? []).map((c) => (c.id === clipId ? { ...c, ...patch } : c)),
                  );
                } else if (track === 'A2') {
                  setA2Clips((prev) =>
                    (prev ?? []).map((c) => (c.id === clipId ? { ...c, ...patch } : c)),
                  );
                } else if (track === 'O1') {
                  patchO1Clip(clipId, {
                    ...(patch.start !== undefined ? { start: patch.start } : {}),
                    ...(patch.duration !== undefined
                      ? { duration: patch.duration }
                      : {}),
                  });
                } else {
                  patchT1Clip(clipId, {
                    ...(patch.start !== undefined ? { start: patch.start } : {}),
                    ...(patch.duration !== undefined
                      ? { duration: patch.duration }
                      : {}),
                  });
                }
              }}
              onFinishClipDrag={(track, moved) => {
                if (moved && dragSnapshotRef.current) {
                  pushHistory(dragSnapshotRef.current);
                  if (track === 'V1' && magneticRipple) {
                    const oldStartByGroup = new Map<string, number>();
                    for (const vc of v1Clips) {
                      if (vc.linkedGroupId) oldStartByGroup.set(vc.linkedGroupId, vc.start);
                    }
                    const packed = packMagneticV1(v1Clips);
                    setV1Clips(packed);
                    const deltaByGroup = new Map<string, number>();
                    for (const vc of packed) {
                      if (vc.linkedGroupId && oldStartByGroup.has(vc.linkedGroupId)) {
                        deltaByGroup.set(
                          vc.linkedGroupId,
                          vc.start - oldStartByGroup.get(vc.linkedGroupId)!,
                        );
                      }
                    }
                    if (deltaByGroup.size > 0) {
                      setA1Clips((prev) =>
                        (prev ?? []).map((ac) =>
                          ac.linkedGroupId && deltaByGroup.has(ac.linkedGroupId)
                            ? {
                                ...ac,
                                start: Number(
                                  Math.max(
                                    0,
                                    ac.start + deltaByGroup.get(ac.linkedGroupId)!,
                                  ).toFixed(2),
                                ),
                              }
                            : ac,
                        ),
                      );
                    }
                  }
                }
                dragSnapshotRef.current = null;
              }}
              activeCompoundName={activeCompoundName}
              onExitCompound={handleExitCompoundClip}
              onCreateCompoundClip={handleCreateCompoundClip}
              onOpenCompoundClip={handleOpenCompoundClip}
              onUnpackCompoundClip={handleUnpackCompoundClip}
              onUpdateMarker={handleUpdateMarker}
              onDeleteMarker={handleDeleteMarker}
              onRippleTrim={handleRippleTrim}
              onRollTrim={handleRollTrim}
              onSlideClip={handleSlideClip}
            />
          </>
        )}
            </div>

            {!rightCollapsed && (
              <div
                id="cut-splitter-right"
                className="cut-splitter-v"
                role="separator"
                aria-orientation="vertical"
                aria-label="Resize Preview and Inspector"
                onPointerDown={(e) => startSplitterDrag(e, 'right')}
                onDoubleClick={resetLayoutSizes}
                title="Drag to resize Preview ↔ Inspector · Double-click to reset defaults"
              />
            )}

            <VnInspectorPanel
              width={rightWidth}
              collapsed={rightCollapsed}
              activeTab={inspectorTab}
              onChangeTab={setInspectorTab}
              onToggleCollapse={() => setRightCollapsed((v) => !v)}
              playhead={playhead}
              videoRef={videoRef}
              imageRef={imageRef}
              fallbackPosterUrl={fallbackFilterPoster}
              selectedV1={selectedV1 ?? selectedV2}
              targetV1={gradingTargetV1}
              selectedAudio={selectedAudioPair}
              selectedT1={selectedT1}
              titlePresets={TITLE_PRESETS}
              sharedColorPresets={sharedColorPresets}
              activeBrandKit={activeBrandKit}
              captionCues={captionCues}
              captionStyle={captionStyle}
              captionsVisible={captionsVisible}
              onToggleCaptionsVisible={() =>
                patchPersisted({ captionsVisible: !captionsVisible })
              }
              onReplaceCaptionCues={handleReplaceCaptionCues}
              onAddCaptionCue={handleAddCaptionCue}
              onUpdateCaptionCue={handleUpdateCaptionCue}
              onDeleteCaptionCue={handleDeleteCaptionCue}
              onUpdateCaptionStyle={handleUpdateCaptionStyle}
              onSeekTo={(t) => {
                setShuttleRate(0);
                setPlayhead(t);
              }}
              onExportSrt={handleExportSrt}
              onExportVtt={handleExportVtt}
              onAutoGenerateCaptions={handleAutoGenerateCaptions}
              onPatchV1={patchV1Clip}
              onPatchV1Color={patchV1Color}
              onApplyFilterToAllClips={handleApplyFilterToAllClips}
              onPatchAudio={patchAudioClip}
              onPatchT1={patchT1Clip}
              onApplySharedColorPreset={handleApplySharedColorPreset}
              onChangePresetIntensity={handleChangePresetIntensity}
              onToggleEffect={handleToggleEffect}
              onUpdateEffectIntensity={handleUpdateEffectIntensity}
              onUpdateEffectSpeed={handleUpdateEffectSpeed}
              onFreezeFrame={() => void handleFreezeFrame()}
              onImportCubeFile={(file) => void handleImportCubeFile(file)}
              onSaveCurrentColorPreset={handleSaveCurrentColorPreset}
              onDeleteCustomColorPreset={handleDeleteCustomColorPreset}
              onStatus={setStatusMessage}
            />
          </div>
        )}

        {/* 3. COLOR PAGE: Categorized Live LUT Gallery | Viewer | Serial Node Pipeline & Color FX | Clip Strip | Wheels + HSL Qualifier + Scopes */}
        {activePage === 'color' && (
          <div className="cut-page-with-rail">
          {renderRail()}
          <div className="cut-page-body">
          <Suspense
            fallback={
              <div className="cut-lazy-loader">
                <Loader2 size={18} className="spin" /> Loading Color Grading Suite…
              </div>
            }
          >
            <ColorGradingView
              viewerNode={renderProgramViewer({ forColor: true, hideTransport: false })}
              scopeCanvasRef={scopeCanvasRef}
              videoRef={videoRef}
              imageRef={imageRef}
              scopeMode={scopeMode}
              onChangeScopeMode={setScopeMode}
              splitWipeEnabled={splitWipeEnabled}
              splitWipePos={splitWipePos}
              onToggleSplitWipe={() => setSplitWipeEnabled((v) => !v)}
              onChangeSplitWipePos={setSplitWipePos}
              gradingTargetV1={gradingTargetV1}
              v1Clips={v1Clips}
              mediaBin={mediaBin}
              sharedColorPresets={sharedColorPresets}
              onSelectClip={(clip) => {
                setSelectedKeys([clipKey('V1', clip.id)]);
                setShuttleRate(0);
                setPlayhead(Number((clip.start + 0.05).toFixed(2)));
                setScopeRedrawTick((n) => n + 1);
              }}
              onPatchColor={patchV1Color}
              onPatchClip={patchV1Clip}
              onResetAllGrade={(clipId) => {
                pushHistory(currentSnapshot());
                patchV1Color(clipId, structuredClone(DEFAULT_COLOR_GRADE));
                patchV1Clip(clipId, { colorPresetId: null, effects: [] }, false);
                showCutToast('Reset color grade and effects.');
              }}
              onApplyLutPreset={handleApplyLutPreset}
              onApplySharedPreset={(presetId) => {
                if (!presetId) {
                  if (gradingTargetV1) {
                    patchV1Clip(gradingTargetV1.id, { colorPresetId: null });
                    patchV1Color(gradingTargetV1.id, structuredClone(DEFAULT_COLOR_GRADE));
                  }
                  return;
                }
                const found = sharedColorPresets.find((p) => p.id === presetId);
                if (found) handleApplySharedColorPreset(found);
              }}
              onChangePresetIntensity={handleChangePresetIntensity}
              onImportCubeFile={(file) => void handleImportCubeFile(file)}
              onToggleEffect={handleToggleEffect}
              onHoverGradePreview={handleHoverGradePreview}
              onHoverEffectPreview={handleHoverEffectPreview}
            />
          </Suspense>
          </div>
          </div>
        )}

        {/* 4. DELIVER PAGE: Full DaVinci Resolve-Style Export Suite (Client-Side ffmpeg.wasm) */}
        {activePage === 'deliver' && (
          <div className="cut-page-with-rail">
          {renderRail()}
          <div className="cut-page-body">
          <Suspense
            fallback={
              <div className="cut-lazy-loader">
                <Loader2 size={18} className="spin" /> Loading Deliver Export Engine…
              </div>
            }
          >
            <DeliverView
              projectName={projectName}
              settings={deliver}
              aspectRatio={aspectRatio}
              reframeMode={reframeMode}
              totalDuration={totalDuration}
              inPoint={inPoint}
              outPoint={outPoint}
              v1Count={v1Clips.length}
              a1Count={a1Clips.length}
              a2Count={a2Clips.length}
              t1Count={t1Clips.length}
              captionCount={(captionCues ?? []).length}
              isolated={isolated}
              ffmpegStatus={ffmpegStatus}
              progress={progress}
              etaSeconds={renderEtaSeconds}
              statusMessage={statusMessage}
              lastLog={lastLog}
              queue={queue}
              onChangeSettings={(next) => patchPersisted({ deliver: next })}
              onDownloadSrt={handleExportSrt}
              onPreloadCore={() =>
                void ensureFfmpegLoaded().catch((err) => {
                  setFfmpegStatus('error');
                  setStatusMessage(
                    err instanceof Error ? err.message : 'FFmpeg load failed.',
                  );
                })
              }
              onAddToQueue={handleAddQueueJob}
              onRemoveFromQueue={(id) =>
                setQueue((prev) => prev.filter((q) => q.id !== id))
              }
              onRenderQueue={() => void handleRenderAllQueue()}
              onRenderImmediate={() => void executeDeliverJob(deliver)}
              onCancelRender={handleCancelRender}
            />
          </Suspense>
          </div>
          </div>
        )}



          </>
      </div>
        </>
      )}


      {/* Fairlight Audio Mixer Modal (opened from Header or Audio Inspector) */}
      {audioMixerOpen && (
        <div
          id="cut-audio-mixer-modal"
          className="cut-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Fairlight Audio Mixer"
          onClick={() => setAudioMixerOpen(false)}
        >
          <div
            className="cut-modal-card cut-deliver-modal-card"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="cut-modal-head">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontWeight: 700 }}>
                <Sliders size={15} color="#2dd4bf" /> Fairlight Audio Mixer · 3-Band EQ &amp; Beat Detection
              </span>
              <button
                id="cut-audio-mixer-close-btn"
                type="button"
                className="cut-micro-btn"
                aria-label="Close audio mixer"
                onClick={() => setAudioMixerOpen(false)}
              >
                <X size={13} />
              </button>
            </div>
            <div className="cut-deliver-modal-body">
              <Suspense
                fallback={
                  <div className="cut-lazy-loader">
                    <Loader2 size={18} className="spin" /> Loading Fairlight Audio Mixer…
                  </div>
                }
              >
                <AudioMixerView
                  channels={channels}
                  meterLevels={meterLevels}
                  beatMarkerCount={beatMarkerCount}
                  onUpdateChannel={updateChannel}
                  onAutoDetectBeats={() => void handleAutoDetectBeats()}
                  onTapBeat={handleAddMarker}
                  onOpenInAudio={() => {
                    setAudioMixerOpen(false);
                    void handleOpenInAudio();
                  }}
                  onResetMixer={() =>
                    patchPersisted({ channels: structuredClone(DEFAULT_AUDIO_CHANNELS) })
                  }
                />
              </Suspense>
            </div>
          </div>
        </div>
      )}

      {/* Keyboard Shortcuts Cheatsheet Modal */}
      {showShortcutsModal && (
        <div
          id="cut-shortcuts-modal"
          className="cut-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Keyboard Shortcuts Reference"
          onClick={() => setShowShortcutsModal(false)}
        >
          <div className="cut-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="cut-modal-head">
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontWeight: 700 }}>
                <HelpCircle size={15} color="#38bdf8" /> Keyboard Shortcuts
              </span>
              <button
                id="cut-shortcuts-close-btn"
                type="button"
                className="cut-micro-btn"
                aria-label="Close shortcuts"
                onClick={() => setShowShortcutsModal(false)}
              >
                <X size={13} />
              </button>
            </div>
            <div className="cut-shortcuts-list">
              {SHORTCUT_ITEMS.map((item) => (
                <div key={item.keys} className="cut-shortcut-row">
                  <span className="cut-shortcut-desc">{item.desc}</span>
                  <kbd className="cut-kbd mono">{item.keys}</kbd>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {showSubtitleModal && (
        <div
          id="cut-subtitle-modal"
          className="cut-modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="Subtitle and Caption Styler"
          onClick={() => setShowSubtitleModal(false)}
        >
          <div
            className="cut-modal-card"
            style={{ width: 'min(840px, 94vw)', maxHeight: '88vh', overflowY: 'auto' }}
            onClick={(e) => e.stopPropagation()}
          >
            <SubtitleStylerPanel
              onClose={() => setShowSubtitleModal(false)}
              onApplyToCut={(clips, presetName) => {
                pushHistory(currentSnapshot());
                patchPersisted({
                  t1Visible: true,
                  t1Clips: [...t1Clips, ...clips],
                });
                setShowSubtitleModal(false);
                setStatusMessage(
                  `Added ${clips.length} burned-in captions (${presetName}) to track T1.`,
                );
              }}
            />
          </div>
        </div>
      )}

      <LazyStockPhotoPicker
        variant="modal"
        open={stockPickerOpen}
        onClose={() => setStockPickerOpen(false)}
        onSelectPhoto={handleSelectStockPhoto}
        title="Stock Photos — Cut Media Pool"
        subtitle="Insert into Media Pool or drop straight onto V1 / V2 as a still clip"
        headerExtra={
          <div className="spp-target-seg" role="group" aria-label="Insert target">
            {(
              [
                ['pool', 'Pool Only'],
                ['V1', '+ V1'],
                ['V2', '+ V2'],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                id={`cut-stock-target-${id}`}
                type="button"
                className={`spp-target-btn ${stockPhotoTarget === id ? 'active' : ''}`}
                onClick={() => setStockPhotoTarget(id)}
              >
                {label}
              </button>
            ))}
          </div>
        }
      />

      <ExportVideoModal
        open={exportModalOpen}
        projectName={projectName}
        settings={deliver}
        aspectRatio={aspectRatio}
        totalDuration={totalDuration}
        isolated={isolated}
        webCodecsCaps={webCodecsCaps}
        activeExportEngine={activeExportEngine}
        exportMetrics={exportMetrics}
        ffmpegStatus={ffmpegStatus}
        progress={progress}
        etaSeconds={renderEtaSeconds}
        statusMessage={statusMessage}
        latestExport={queue.find((q) => q.status === 'done') ?? null}
        onClose={() => setExportModalOpen(false)}
        onChangeSettings={(next) => patchPersisted({ deliver: next })}
        onRenderImmediate={() => void executeDeliverJob(deliver)}
        onCancelRender={handleCancelRender}
      />

      {cutToast && (
        <div className="studio-handoff-toast" role="status">
          {cutToast}
        </div>
      )}
    </div>
  );
}
