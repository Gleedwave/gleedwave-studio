import {
  useEffect,
  useRef,
  useState,
  useCallback,
  useMemo,
  type ChangeEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import type { StudioHandoffState } from '../utils/studioRouter';
import type { FFmpeg } from '@ffmpeg/ffmpeg';
import {
  ArrowLeft,
  FolderOpen,
  Scissors,
  Palette,
  Sliders,
  Rocket,
  Moon,
  Sun,
  Cpu,
  RotateCcw,
  Activity,
  PanelLeftClose,
  PanelLeftOpen,
  PanelRightClose,
  PanelRightOpen,
  HelpCircle,
  X,
  CloudUpload,
  Check,
  Loader2,
  Sparkles,
  Subtitles,
  Send,
  ChevronDown,
  Image as ImageIcon,
  LayoutTemplate,
} from 'lucide-react';
import { useStudioProject } from '../utils/projectStore';
import { useSharedBrandKit } from '../utils/brandKitStore';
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
import {
  ASPECT_RATIO_DIMENSIONS,
  CUT_SCHEMA_VERSION,
  DEFAULT_AUDIO_CHANNELS,
  DEFAULT_COLOR_GRADE,
  DEFAULT_CUT_PERSISTED_STATE,
  DEFAULT_T1_CLIPS,
  DEFAULT_TRANSFORM,
  DELIVER_PRESETS,
  OVERLAY_ELEMENT_PRESETS,
  type AspectRatioPreset,
  type AudioChannelState,
  type AudioClip,
  type CaptionCue,
  type CaptionStyle,
  type ClipColorGrade,
  type ClipTransform,
  type CutPageTab,
  type CutPersistedState,
  type DeliverQueueItem,
  type DeliverSettings,
  type InspectorTabId,
  type MediaAsset,
  type OverlayClip,
  type ReframeMode,
  type SampleClipId,
  type ScopeMode,
  type TextClip,
  type TimelineMarker,
  type TimelineSnapshot,
  type TimelineTool,
  type TrackId,
  type TransitionKind,
  type VideoClip,
  type ViewerZoomMode,
  type VoiceEffectId,
  clipKey,
  computeFadeMultiplier,
  dbToGain,
  fmtShortTime,
  makeId,
  normalizeCutPersistedState,
} from '../cut/types';
import { downloadSrtFile } from '../cut/srtUtils';
import {
  SAMPLE_CLIP_CATALOG,
  createMediaAssetFromBlob,
  generateSampleClipBundle,
} from '../cut/mediaUtils';
import { buildLiveGradeCss, renderVideoScope } from '../cut/colorUtils';
import { loadSelfHostedFfmpeg, runDeliverExport } from '../cut/ffmpegExport';
import { getVoiceEffectPreset, makeDistortionCurve } from '../cut/voiceEffects';
import { ColorWheel } from '../cut/ColorWheel';
import { MediaPoolView } from '../cut/MediaPoolView';
import { AudioMixerView } from '../cut/AudioMixerView';
import { DeliverView } from '../cut/DeliverView';
import { ProgramViewer } from '../cut/ProgramViewer';
import { RecorderModal } from '../cut/RecorderModal';
import { MagneticTimeline, type ClipDragMode } from '../cut/MagneticTimeline';
import {
  VnMediaLibrary,
  type TitlePresetItem,
  type TransitionPresetItem,
  type VnLibraryTab,
} from '../cut/VnMediaLibrary';
import { VnInspectorPanel } from '../cut/VnInspectorPanel';

const SHORTCUT_ITEMS: { keys: string; desc: string }[] = [
  { keys: 'Space', desc: 'Play / Pause timeline' },
  { keys: 'J / K / L', desc: 'Reverse / Stop / Forward shuttle (1x–4x)' },
  { keys: '← / →', desc: 'Step backward / forward 1 frame' },
  { keys: '↑ / ↓', desc: 'Jump to previous / next cut point' },
  { keys: 'A', desc: 'Select tool' },
  { keys: 'B / S', desc: 'Blade tool / Split at playhead' },
  { keys: 'N', desc: 'Toggle magnetic snapping' },
  { keys: 'M', desc: 'Drop timeline marker at playhead' },
  { keys: 'Cmd / Ctrl + L', desc: 'Link or Unlink V1 + A1 pair' },
  { keys: 'Cmd / Ctrl + Z', desc: 'Undo (add Shift to Redo)' },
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
      fontSize: 32,
      position: 'center',
      posX: 50,
      posY: 74,
      opacity: 1,
      fadeIn: 0.12,
      fadeOut: 0.12,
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
    kind: 'slide-left',
    label: 'Slide Push',
    desc: 'Crisp horizontal slide entrance',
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

  const [handoffMenuOpen, setHandoffMenuOpen] = useState(false);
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
  const activeVideoUrlRef = useRef<string | null>(null);
  const activeA1UrlRef = useRef<string | null>(null);
  const activeA2UrlRef = useRef<string | null>(null);
  const dragSnapshotRef = useRef<TimelineSnapshot | null>(null);
  const seekRafRef = useRef<number | null>(null);
  const pendingSeekRef = useRef<{ video: HTMLVideoElement; time: number } | null>(
    null,
  );
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recorderChunksRef = useRef<Blob[]>([]);

  // Web Audio graph refs for Fairlight EQ + Voice Effect DSP + live peak meters
  const audioCtxRef = useRef<AudioContext | null>(null);
  const audioNodesRef = useRef<Partial<Record<'A1' | 'A2', AudioStripNodes>>>({});

  const {
    projectName,
    setProjectName,
    data: persisted,
    setData: setPersisted,
    saveStatus,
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

  const { activeKit: brandKit } = useSharedBrandKit();
  const [showSubtitleModal, setShowSubtitleModal] = useState(false);
  const [activePage, setActivePage] = useState<CutPageTab>('edit');
  const [libraryTab, setLibraryTab] = useState<VnLibraryTab>('media');
  const [inspectorTab, setInspectorTab] = useState<InspectorTabId>('voice');
  const [scopeMode, setScopeMode] = useState<ScopeMode>('parade');
  const [timelineTool, setTimelineTool] = useState<TimelineTool>('select');

  // Resizable panel dimensions tuned for sleek VN 3-column desktop proportions
  const [leftWidth, setLeftWidth] = useState(244);
  const [rightWidth, setRightWidth] = useState(242);
  const [timelineHeight, setTimelineHeight] = useState(238);
  const [leftCollapsed, setLeftCollapsed] = useState(false);
  const [rightCollapsed, setRightCollapsed] = useState(false);
  const [viewerZoom, setViewerZoom] = useState<ViewerZoomMode>('fit');
  const [transformMode, setTransformMode] = useState(false);
  const [loopPlayback, setLoopPlayback] = useState(false);
  const [isRecordingVoiceover, setIsRecordingVoiceover] = useState(false);
  const [showShortcutsModal, setShowShortcutsModal] = useState(false);
  const [recorderOpen, setRecorderOpen] = useState(false);

  const [mediaBin, setMediaBin] = useState<MediaAsset[]>([]);
  const [pairedAudioAssets, setPairedAudioAssets] = useState<MediaAsset[]>([]);
  const [v1Clips, setV1Clips] = useState<VideoClip[]>([]);
  const [a1Clips, setA1Clips] = useState<AudioClip[]>([]);
  const [a2Clips, setA2Clips] = useState<AudioClip[]>([]);
  const [selectedKeys, setSelectedKeys] = useState<string[]>([
    clipKey('T1', DEFAULT_T1_CLIPS[0].id),
  ]);

  const [past, setPast] = useState<TimelineSnapshot[]>([]);
  const [future, setFuture] = useState<TimelineSnapshot[]>([]);

  const [playhead, setPlayhead] = useState(0);
  const [shuttleRate, setShuttleRate] = useState(0);
  const [scopeRedrawTick, setScopeRedrawTick] = useState(0);

  const [meterLevels, setMeterLevels] = useState<
    Record<'V1' | 'A1' | 'A2' | 'MASTER', number>
  >({ V1: 0, A1: 0, A2: 0, MASTER: 0 });

  const [importingMedia, setImportingMedia] = useState(false);
  const [generatingSampleId, setGeneratingSampleId] =
    useState<SampleClipId | null>(null);

  const [queue, setQueue] = useState<DeliverQueueItem[]>([]);
  const [ffmpegStatus, setFfmpegStatus] = useState<
    'idle' | 'loading' | 'ready' | 'processing' | 'error'
  >('idle');
  const [progress, setProgress] = useState(0);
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
    snapEnabled,
    magneticRipple,
    safeGuides,
    aspectRatio,
    reframeMode,
    reframeFocusX,
    reframeFocusY,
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
      a1Clips: a1Clips ?? [],
      a2Clips: a2Clips ?? [],
      t1Clips: t1Clips ?? [],
      o1Clips: o1Clips ?? [],
      markers: markers ?? [],
    }),
    [v1Clips, a1Clips, a2Clips, t1Clips, o1Clips, markers],
  );

  const pushHistory = useCallback((snap: TimelineSnapshot) => {
    setPast((prev) => [...prev.slice(-39), snap]);
    setFuture([]);
  }, []);

  const applySnapshot = useCallback(
    (snap: TimelineSnapshot) => {
      setV1Clips(snap.v1Clips ?? []);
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
    const mA1 = (a1Clips ?? []).reduce((m, c) => Math.max(m, c.start + c.duration), 0);
    const mA2 = (a2Clips ?? []).reduce((m, c) => Math.max(m, c.start + c.duration), 0);
    const mT1 = (t1Clips ?? []).reduce((m, c) => Math.max(m, c.start + c.duration), 0);
    const mO1 = (o1Clips ?? []).reduce((m, c) => Math.max(m, c.start + c.duration), 0);
    return Math.max(8, Number(Math.max(mV1, mA1, mA2, mT1, mO1).toFixed(2)));
  }, [v1Clips, a1Clips, a2Clips, t1Clips, o1Clips]);

  const activeV1Clip = useMemo(
    () =>
      (v1Clips ?? []).find(
        (c) => playhead >= c.start && playhead < c.start + c.duration,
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
        (c) => playhead >= c.start && playhead < c.start + c.duration,
      ) ?? null,
    [a1Clips, playhead],
  );

  const activeA2Clip = useMemo(
    () =>
      (a2Clips ?? []).find(
        (c) => playhead >= c.start && playhead < c.start + c.duration,
      ) ?? null,
    [a2Clips, playhead],
  );

  const activeT1Clips = useMemo(() => {
    if (!t1Visible) return [];
    return (t1Clips ?? []).filter(
      (c) => playhead >= c.start && playhead <= c.start + c.duration,
    );
  }, [t1Visible, t1Clips, playhead]);

  const activeO1Clips = useMemo(() => {
    if (!o1Visible) return [];
    return (o1Clips ?? []).filter(
      (c) => playhead >= c.start && playhead <= c.start + c.duration,
    );
  }, [o1Visible, o1Clips, playhead]);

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

  const gradingTargetV1 = selectedV1 ?? activeV1Clip ?? v1Clips[0] ?? null;

  const selectedAudioPair = selectedA1
    ? { track: 'A1' as const, clip: selectedA1 }
    : selectedA2
      ? { track: 'A2' as const, clip: selectedA2 }
      : null;

  const targetVoiceAudio = useMemo<{ track: 'A1' | 'A2'; clip: AudioClip } | null>(() => {
    if (selectedA1) return { track: 'A1', clip: selectedA1 };
    if (selectedA2) return { track: 'A2', clip: selectedA2 };
    if (gradingTargetV1?.linkedGroupId) {
      const linked = (a1Clips ?? []).find(
        (a) => a.linkedGroupId === gradingTargetV1.linkedGroupId,
      );
      if (linked) return { track: 'A1', clip: linked };
    }
    if (activeA1Clip) return { track: 'A1', clip: activeA1Clip };
    if (activeA2Clip) return { track: 'A2', clip: activeA2Clip };
    if ((a1Clips ?? [])[0]) return { track: 'A1', clip: a1Clips[0] };
    if ((a2Clips ?? [])[0]) return { track: 'A2', clip: a2Clips[0] };
    return null;
  }, [selectedA1, selectedA2, gradingTargetV1, activeA1Clip, activeA2Clip, a1Clips, a2Clips]);

  // Wire Web Audio 3-Band EQ + Voice Effect DSP (HPF/LPF/WaveShaper/Delay/LFO) + Pan + Gain + Analyser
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

    const wireTrack = (track: 'A1' | 'A2', el: HTMLAudioElement | null) => {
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
        gain.connect(analyser);
        analyser.connect(ctx.destination);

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
          analyser,
        };
      } catch {
        // Ignore if element was already attached.
      }
    };

    wireTrack('A1', audioA1Ref.current);
    wireTrack('A2', audioA2Ref.current);
  }, []);

  // Push Fairlight EQ + active Voice Effect DSP parameters to Web Audio nodes
  useEffect(() => {
    const activeByTrack: Record<'A1' | 'A2', AudioClip | null> = {
      A1: activeA1Clip,
      A2: activeA2Clip,
    };

    for (const track of ['A1', 'A2'] as const) {
      const nodes = audioNodesRef.current[track];
      const ch = channels[track];
      if (!nodes || !ch) continue;
      const fx = getVoiceEffectPreset(activeByTrack[track]?.voiceEffect);

      nodes.hpf.frequency.value = fx.highpassHz;
      nodes.lpf.frequency.value = fx.lowpassHz;
      nodes.low.gain.value = Math.max(-18, Math.min(18, ch.eqLow + fx.lowGain));
      nodes.mid.frequency.value = fx.midFreq;
      nodes.mid.gain.value = Math.max(-18, Math.min(18, ch.eqMid + fx.midGain));
      nodes.high.gain.value = Math.max(-18, Math.min(18, ch.eqHigh + fx.highGain));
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

      nodes.pan.pan.value = ch.pan;
      nodes.gain.gain.value = isTrackAudible(track, channels)
        ? Math.min(2.5, dbToGain(ch.gainDb))
        : 0;
    }
  }, [channels, activeA1Clip, activeA2Clip]);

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

  // Sync <video>, A1 <audio>, and A2 <audio> to playhead, shuttleRate, speed, voice DSP pitch, and Fairlight mixer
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
        const currentDomSrc = video.getAttribute('src');
        if (
          currentDomSrc !== viewerAsset.url ||
          activeVideoUrlRef.current !== viewerAsset.url
        ) {
          activeVideoUrlRef.current = viewerAsset.url;
          video.src = viewerAsset.url;
          video.load();
        }
        const localTime = Math.max(0, playhead - viewerClip.start);
        const fade = computeFadeMultiplier(
          localTime,
          viewerClip.duration,
          viewerClip.fadeIn,
          viewerClip.fadeOut,
        );
        const chGain = dbToGain(channels.V1.gainDb);
        video.volume = Math.max(0, Math.min(1, viewerClip.volume * chGain * fade));

        const srcSpan = viewerClip.duration * viewerClip.speed;
        const rawTargetSrc = viewerClip.reverse
          ? Math.max(
              viewerClip.sourceStart,
              viewerClip.sourceStart + srcSpan - localTime * viewerClip.speed,
            )
          : Math.min(
              viewerClip.sourceDuration,
              viewerClip.sourceStart + localTime * viewerClip.speed,
            );
        const targetSrc = isForwardNormal
          ? rawTargetSrc
          : Math.min(
              Math.max(0, viewerClip.sourceDuration - 0.04),
              Math.max(0.04, rawTargetSrc),
            );

        if (isForwardNormal && !viewerClip.reverse && activeV1Clip) {
          video.playbackRate = Math.max(
            0.25,
            Math.min(4, viewerClip.speed * shuttleRate),
          );
          if (Math.abs(video.currentTime - targetSrc) > 0.2) {
            scheduleVideoSeek(video, targetSrc);
          }
          if (video.paused) void video.play().catch(() => {});
        } else {
          if (!video.paused) video.pause();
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
      el: HTMLAudioElement | null,
      clip: AudioClip | null,
      urlRef: React.MutableRefObject<string | null>,
    ) => {
      if (!el) return;
      const audible = isTrackAudible(track, channels) && isForwardNormal;
      el.muted = !audible;
      if (clip) {
        const asset = mediaBinById.get(clip.mediaId);
        if (asset) {
          if (urlRef.current !== asset.url) {
            urlRef.current = asset.url;
            el.src = asset.url;
          }
          const localTime = Math.max(0, playhead - clip.start);
          const fade = computeFadeMultiplier(
            localTime,
            clip.duration,
            clip.fadeIn,
            clip.fadeOut,
          );
          const chGain = dbToGain(channels[track].gainDb);
          el.volume = Math.max(0, Math.min(1, clip.volume * chGain * fade));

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

    syncAudioTrack('A1', audioA1Ref.current, activeA1Clip, activeA1UrlRef);
    syncAudioTrack('A2', audioA2Ref.current, activeA2Clip, activeA2UrlRef);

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
    playhead,
    shuttleRate,
    channels,
    mediaBinById,
    scheduleVideoSeek,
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

  // Live Color Scopes rendering loop
  useEffect(() => {
    if (activePage !== 'color') return;
    let rafId = 0;
    const grade = gradingTargetV1?.color ?? DEFAULT_COLOR_GRADE;

    const draw = () => {
      const canvas = scopeCanvasRef.current;
      if (canvas) {
        const src =
          activeV1Clip?.kind === 'image' ? imageRef.current : videoRef.current;
        renderVideoScope(canvas, src, scopeMode, grade);
      }
      if (shuttleRate !== 0) {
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
    activeV1Clip,
    playhead,
    shuttleRate,
    scopeRedrawTick,
  ]);

  // Fairlight Peak Meter polling loop
  useEffect(() => {
    if (activePage !== 'audio') return;
    const dataArr = new Uint8Array(128);
    const interval = window.setInterval(() => {
      const readAnalyser = (track: 'A1' | 'A2'): number => {
        const node = audioNodesRef.current[track]?.analyser;
        if (!node) return 0;
        node.getByteTimeDomainData(dataArr);
        let peak = 0;
        for (let i = 0; i < dataArr.length; i += 1) {
          const v = Math.abs((dataArr[i] - 128) / 128);
          if (v > peak) peak = v;
        }
        return Math.min(1, peak * 2.2);
      };

      const isPlaying = shuttleRate !== 0;
      const sampleWavePeak = (clip: AudioClip | null, track: 'A1' | 'A2'): number => {
        if (!isPlaying || !clip || !isTrackAudible(track, channels)) return 0;
        const live = readAnalyser(track);
        if (live > 0.02) return live;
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
      const v1Lvl =
        isPlaying &&
        activeV1Clip &&
        activeV1Clip.kind === 'video' &&
        !activeV1Clip.audioDetached &&
        isTrackAudible('V1', channels)
          ? Math.min(
              1,
              (0.28 + 0.16 * Math.abs(Math.sin(playhead * 9))) *
                activeV1Clip.volume *
                dbToGain(channels.V1.gainDb),
            )
          : 0;
      const masterLvl = Math.min(1, Math.max(v1Lvl, a1Lvl, a2Lvl) * 1.05);

      setMeterLevels({ V1: v1Lvl, A1: a1Lvl, A2: a2Lvl, MASTER: masterLvl });
    }, 80);
    return () => window.clearInterval(interval);
  }, [
    activePage,
    shuttleRate,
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
      explicitTrack?: 'V1' | 'A1' | 'A2',
      explicitStart?: number,
    ) => {
      pushHistory(currentSnapshot());

      if (asset.kind === 'audio') {
        const targetTrack = explicitTrack === 'A2' ? 'A2' : 'A1';
        const existing = (targetTrack === 'A2' ? a2Clips : a1Clips) ?? [];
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
    [a1Clips, a2Clips, v1Clips, magneticRipple, currentSnapshot, pushHistory],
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
    void registerFilesToBin(files, activePage !== 'media');
    e.target.value = '';
  };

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
        const sourceLabels: Record<string, string> = {
          audio: 'Audio',
          photo: 'Photo',
          canvas: 'Canvas',
          stage: 'Stage 3D',
          board: 'Board',
          code: 'Code',
          cut: 'Cut',
        };
        const sourceLabel = sourceLabels[payload.sourceTool] ?? 'Studio';
        const trackLabel = payload.sourceTool === 'audio' ? 'A1' : 'V1';
        const msg = `Loaded "${payload.name}" from ${sourceLabel} into Media Library & ${trackLabel}.`;
        setStatusMessage(msg);
        showCutToast(msg);
      }
      const next = new URLSearchParams(window.location.search);
      next.delete('handoff');
      setSearchParams(next, { replace: true });
    })();
  }, [handoffIdParam, setSearchParams, registerFilesToBin, showCutToast]);

  const handleGenerateSample = useCallback(
    async (sampleId: SampleClipId, autoAdd = true) => {
      try {
        setGeneratingSampleId(sampleId);
        const meta =
          SAMPLE_CLIP_CATALOG.find((s) => s.id === sampleId) ??
          SAMPLE_CLIP_CATALOG[0];
        setStatusMessage(`Generating "${meta.label}" (${meta.duration}s)…`);
        const { primary, pairedAudio } = await generateSampleClipBundle(sampleId);
        if (pairedAudio) {
          mediaBinMapRef.current.set(pairedAudio.id, pairedAudio);
          setPairedAudioAssets((prev) => [pairedAudio, ...prev]);
        }
        mediaBinMapRef.current.set(primary.id, primary);
        setMediaBin((prev) => [primary, ...prev]);
        if (autoAdd) {
          addAssetToTimeline(primary);
        } else {
          setStatusMessage(`Added "${meta.label}" to Media Pool.`);
        }
      } catch (err) {
        setStatusMessage(
          err instanceof Error ? err.message : 'Unable to generate sample clip.',
        );
      } finally {
        setGeneratingSampleId(null);
      }
    },
    [addAssetToTimeline],
  );

  const handleAddTitlePreset = useCallback(
    (preset: Omit<TextClip, 'id' | 'track' | 'start'>) => {
      pushHistory(currentSnapshot());
      const clip: TextClip = {
        ...preset,
        id: makeId('t1'),
        track: 'T1',
        start: Number(Math.max(0, playhead).toFixed(2)),
      };
      patchPersisted({ t1Visible: true, t1Clips: [...t1Clips, clip] });
      setSelectedKeys([clipKey('T1', clip.id)]);
      setInspectorTab('text');
      setStatusMessage(`Inserted "${clip.text}" on T1.`);
    },
    [playhead, t1Clips, currentSnapshot, pushHistory, patchPersisted],
  );

  const handleAddOverlayPreset = useCallback(
    (preset: (typeof OVERLAY_ELEMENT_PRESETS)[number]) => {
      pushHistory(currentSnapshot());
      const clip: OverlayClip = {
        id: makeId('o1'),
        track: 'O1',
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
    [playhead, o1Clips, currentSnapshot, pushHistory, patchPersisted],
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
      setStatusMessage('Unlinked V1 video and A1 audio clips.');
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
    }
  }, [linkCandidate, currentSnapshot, pushHistory]);

  const handleDeleteSelected = useCallback(() => {
    if (selectedKeys.length === 0) return;
    const toRemove = new Set(selectedKeys);
    const brokenGroups = new Set<string>();
    for (const c of v1Clips ?? []) {
      if (c.linkedGroupId && toRemove.has(clipKey('V1', c.id))) {
        brokenGroups.add(c.linkedGroupId);
      }
    }
    for (const c of a1Clips ?? []) {
      if (c.linkedGroupId && toRemove.has(clipKey('A1', c.id))) {
        brokenGroups.add(c.linkedGroupId);
      }
    }

    pushHistory(currentSnapshot());
    setV1Clips((prev) => {
      const remaining = (prev ?? [])
        .filter((c) => !toRemove.has(clipKey('V1', c.id)))
        .map((c) =>
          c.linkedGroupId && brokenGroups.has(c.linkedGroupId)
            ? { ...c, linkedGroupId: undefined }
            : c,
        );
      return magneticRipple ? packMagneticV1(remaining) : remaining;
    });
    setA1Clips((prev) =>
      (prev ?? [])
        .filter((c) => !toRemove.has(clipKey('A1', c.id)))
        .map((c) =>
          c.linkedGroupId && brokenGroups.has(c.linkedGroupId)
            ? { ...c, linkedGroupId: undefined }
            : c,
        ),
    );
    setA2Clips((prev) => (prev ?? []).filter((c) => !toRemove.has(clipKey('A2', c.id))));
    patchPersisted({
      t1Clips: (t1Clips ?? []).filter((c) => !toRemove.has(clipKey('T1', c.id))),
      o1Clips: (o1Clips ?? []).filter((c) => !toRemove.has(clipKey('O1', c.id))),
    });
    setSelectedKeys([]);
    setStatusMessage(`Deleted ${toRemove.size} clip(s).`);
  }, [
    selectedKeys,
    v1Clips,
    a1Clips,
    magneticRipple,
    t1Clips,
    o1Clips,
    currentSnapshot,
    pushHistory,
    patchPersisted,
  ]);

  const handleDuplicateSelected = useCallback(() => {
    if (selectedKeys.length !== 1) return;
    const [track, id] = selectedKeys[0].split(':') as [TrackId, string];
    pushHistory(currentSnapshot());
    if (track === 'V1') {
      const orig = (v1Clips ?? []).find((c) => c.id === id);
      if (!orig) return;
      const copy: VideoClip = {
        ...orig,
        id: makeId('v1'),
        name: `${orig.name} Copy`,
        start: Number((orig.start + orig.duration).toFixed(2)),
        linkedGroupId: undefined,
        transform: { ...orig.transform },
        color: structuredClone(orig.color),
      };
      setV1Clips((prev) => {
        const next = [...(prev ?? []), copy];
        return magneticRipple ? packMagneticV1(next) : next;
      });
      setSelectedKeys([clipKey('V1', copy.id)]);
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
    for (const c of a1Clips ?? []) {
      pts.add(Number(c.start.toFixed(2)));
      pts.add(Number((c.start + c.duration).toFixed(2)));
    }
    for (const m of markers ?? []) {
      pts.add(Number(m.time.toFixed(2)));
    }
    return [...pts].sort((a, b) => a - b);
  }, [v1Clips, a1Clips, markers, totalDuration]);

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
      } else if (key === 'a') {
        event.preventDefault();
        setTimelineTool('select');
      } else if (key === 'b') {
        event.preventDefault();
        setTimelineTool('blade');
      } else if (key === 's') {
        event.preventDefault();
        handleSplitAtTime(playhead);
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
    handleToggleLinkSelected,
    handleFitZoom,
    handleTogglePlay,
    handleShuttle,
    handleStepFrame,
    handlePrevCut,
    handleNextCut,
    handleSplitAtTime,
    playhead,
    patchPersisted,
    snapEnabled,
    handleAddMarker,
    selectedKeys,
    handleDeleteSelected,
  ]);

  // Clip mutators
  const patchV1Clip = useCallback(
    (id: string, patch: Partial<VideoClip>, record = false) => {
      if (record) pushHistory(currentSnapshot());
      setV1Clips((prev) => {
        const next = prev.map((c) => {
          if (c.id !== id) return c;
          const updated = { ...c, ...patch };
          if (patch.speed !== undefined && c.kind === 'video') {
            const rem = Math.max(0.2, c.sourceDuration - c.sourceStart);
            updated.duration = Number(Math.max(0.25, rem / patch.speed).toFixed(2));
          }
          return updated;
        });
        return patch.speed !== undefined && magneticRipple
          ? packMagneticV1(next)
          : next;
      });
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
    },
    [],
  );

  const patchAudioClip = useCallback(
    (track: 'A1' | 'A2', id: string, patch: Partial<AudioClip>) => {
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
    [],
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

  // Voice Effect preset application (updates A1/A2 Web Audio DSP + V1 metadata)
  const handleApplyVoiceEffect = useCallback(
    (effectId: VoiceEffectId) => {
      ensureAudioGraph();
      const preset = getVoiceEffectPreset(effectId);
      if (targetVoiceAudio) {
        patchAudioClip(targetVoiceAudio.track, targetVoiceAudio.clip.id, {
          voiceEffect: effectId,
        });
      }
      if (gradingTargetV1) {
        patchV1Clip(gradingTargetV1.id, { voiceEffect: effectId });
      }
      setStatusMessage(
        effectId === 'none'
          ? 'Cleared Voice Effect (dry audio).'
          : `Applied "${preset.label}" Web Audio voice DSP (${preset.shortDesc}).`,
      );
    },
    [ensureAudioGraph, targetVoiceAudio, gradingTargetV1, patchAudioClip, patchV1Clip],
  );

  // Quick Middle Toolbar Actions: Freeze Frame, Voiceover/Mic, SRT Captions, Cut '+' Transition Cycle
  const handleFreezeFrame = useCallback(async () => {
    const vid = videoRef.current;
    if (!vid || !activeV1Clip || vid.readyState < 2 || vid.videoWidth === 0) {
      setStatusMessage('Move playhead onto a video clip to capture a Freeze Frame.');
      return;
    }
    try {
      const canvas = document.createElement('canvas');
      canvas.width = vid.videoWidth;
      canvas.height = vid.videoHeight;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.drawImage(vid, 0, 0, canvas.width, canvas.height);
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
      setStatusMessage(`Inserted 2.0s Freeze Frame at ${fmtShortTime(playhead)}.`);
    } catch {
      setStatusMessage('Unable to capture freeze frame from current video.');
    }
  }, [activeV1Clip, playhead, addAssetToTimeline]);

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
    setLibraryTab('captions');
    setLeftCollapsed(false);
    setStatusMessage('Opened SRT Captions editor — import .srt/.vtt or add cues inline.');
  }, []);

  const handleSaveRecording = useCallback(
    async (blob: Blob, filename: string): Promise<MediaAsset | null> => {
      try {
        const asset = await createMediaAssetFromBlob(blob, filename);
        mediaBinMapRef.current.set(asset.id, asset);
        setMediaBin((prev) => [asset, ...prev]);
        setLibraryTab('media');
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
      patchPersisted({
        aspectRatio: nextRatio,
        reframeMode: nextRatio === '16:9' ? 'fit' : 'fill',
        deliver: nextDeliver,
      });
      setStatusMessage(
        `Canvas reframed to ${dims.label} (${dims.width}×${dims.height}).`,
      );
    },
    [deliver, patchPersisted],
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
      navigate(`/canvas/edit?handoff=${encodeURIComponent(id)}`);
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

  // Resizable splitter drag helper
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
        setLeftWidth(Math.max(200, Math.min(360, startVal + (mv.clientX - startX))));
      } else if (kind === 'right') {
        setRightWidth(Math.max(210, Math.min(360, startVal - (mv.clientX - startX))));
      } else {
        setTimelineHeight(Math.max(176, Math.min(380, startVal - (mv.clientY - startY))));
      }
    };
    const onUp = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
  };

  // Self-hosted FFmpeg.wasm loader & Deliver execution
  const ensureFfmpegLoaded = useCallback(async (): Promise<FFmpeg> => {
    if (ffmpegRef.current && ffmpegRef.current.loaded) return ffmpegRef.current;
    setFfmpegStatus('loading');
    const instance = await loadSelfHostedFfmpeg(
      setStatusMessage,
      setProgress,
      setLastLog,
    );
    ffmpegRef.current = instance;
    setFfmpegStatus('ready');
    return instance;
  }, []);

  const executeDeliverJob = useCallback(
    async (jobSettings: DeliverSettings, jobId?: string) => {
      try {
        const ffmpeg = await ensureFfmpegLoaded();
        setFfmpegStatus('processing');
        setProgress(6);
        if (jobId) {
          setQueue((prev) =>
            (prev ?? []).map((q) =>
              q.id === jobId ? { ...q, status: 'rendering', progress: 10 } : q,
            ),
          );
        }

        const res = await runDeliverExport({
          ffmpeg,
          mediaBin: mediaBinMapRef.current,
          v1Clips,
          a1Clips,
          a2Clips,
          t1Clips,
          t1Visible,
          captionCues,
          captionStyle,
          captionsVisible,
          brandAccentColor: activeBrandKit.accentColor,
          reframeMode,
          reframeFocusX,
          reframeFocusY,
          channels,
          settings: jobSettings,
          selectedV1Clip: selectedV1 ?? activeV1Clip ?? v1Clips[0] ?? null,
          onStatus: setStatusMessage,
          onProgress: (pct) => {
            setProgress(pct);
            if (jobId) {
              setQueue((prev) =>
                (prev ?? []).map((q) => (q.id === jobId ? { ...q, progress: pct } : q)),
              );
            }
          },
        });

        const slug = (projectName.trim() || 'gleedwave-cut')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-');
        const outName = `${slug}-${jobSettings.presetId}.${res.ext}`;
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
        setStatusMessage(`Delivered ${outName} (${(res.blob.size / 1024).toFixed(1)} KB).`);

        const a = document.createElement('a');
        a.href = outUrl;
        a.download = outName;
        a.click();
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Deliver render failed.';
        setFfmpegStatus('error');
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
      captionCues,
      captionStyle,
      captionsVisible,
      activeBrandKit.accentColor,
      reframeMode,
      reframeFocusX,
      reframeFocusY,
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
      name: `${projectName.trim() || 'Master'} · ${meta.label}`,
      presetId: deliver.presetId,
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
          width: preset.width,
          height: preset.height,
          fps: job.fps,
          bitrateKbps: job.bitrateKbps,
          burnTextOverlays: deliver.burnTextOverlays,
          burnCaptions: deliver.burnCaptions,
        },
        job.id,
      );
    }
  };

  const isBusy = ffmpegStatus === 'loading' || ffmpegStatus === 'processing';
  const showTimeline =
    activePage === 'edit' || activePage === 'color' || activePage === 'audio';

  const handleSwitchPage = useCallback(
    (nextPage: CutPageTab) => {
      if (nextPage === 'color' && !activeV1Clip && gradingTargetV1) {
        setShuttleRate(0);
        setPlayhead(Number((gradingTargetV1.start + 0.05).toFixed(2)));
      }
      setActivePage(nextPage);
      if (nextPage === 'color') {
        setScopeRedrawTick((n) => n + 1);
      }
    },
    [activeV1Clip, gradingTargetV1],
  );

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

  return (
    <div className={`workspace-page cut-pro-shell ${darkMode ? 'cut-dark' : 'cut-light'}`}>
      {/* Hidden file input & A1/A2 audio engines */}
      <input
        ref={mediaInputRef}
        id="cut-file-input"
        type="file"
        accept="video/*,audio/*,image/*"
        multiple
        onChange={handleFileInput}
        style={{ display: 'none' }}
      />
      <audio ref={audioA1Ref} style={{ display: 'none' }} />
      <audio ref={audioA2Ref} style={{ display: 'none' }} />

      {/* 1. VN-Style Compact Top Project Bar */}
      <header className="vn-top-bar" aria-label="Project Header">
        <div className="vn-top-left">
          <button
            id="vn-back-home-btn"
            type="button"
            className="vn-top-icon-btn"
            title="Back to Studio Home"
            onClick={() => navigate('/')}
          >
            <ArrowLeft size={14} />
          </button>
          <div className="vn-breadcrumb">
            <span className="vn-crumb-root">Cut</span>
            <span className="vn-crumb-sep">/</span>
            <span className="vn-crumb-name">{projectName || 'Untitled'}</span>
          </div>
          <span
            className={`vn-ffmpeg-chip ${ffmpegStatus === 'ready' ? 'ready' : ''}`}
            title={statusMessage}
          >
            <Cpu size={11} />
            {ffmpegStatus === 'ready'
              ? 'ffmpeg Ready'
              : ffmpegStatus === 'loading'
                ? 'Loading WASM…'
                : ffmpegStatus === 'processing'
                  ? `Render ${progress}%`
                  : 'ffmpeg Local'}
          </span>
        </div>

        <div className="vn-top-center">
          <input
            id="cut-project-name-input"
            type="text"
            className="vn-title-input"
            value={projectName}
            onChange={(e) => setProjectName(e.target.value)}
            aria-label="Project Title"
            placeholder="Untitled Project"
          />
          <span className="vn-save-pill" title="Auto-saved locally">
            {saveStatus === 'saving' ? (
              <Loader2 size={11} className="spin" />
            ) : (
              <Check size={11} color="#22c55e" />
            )}
            <span>{saveStatus === 'saving' ? 'Saving' : 'Saved'}</span>
          </span>
        </div>

        <div className="vn-top-right">
          <button
            id="cut-brand-title-btn"
            type="button"
            className="vn-top-btn"
            title={`Insert Brand Lower-Third & Overlay (${brandKit?.name ?? 'Brand Kit'})`}
            onClick={() => {
              if (!brandKit) return;
              handleAddTitlePreset({
                text: `${brandKit.name} · Featured Clip`,
                duration: 4.0,
                color: '#ffffff',
                bgColor: brandKit.colors.primary,
                pillBg: true,
                textShadow: true,
                fontSize: 38,
                position: 'bottom',
                posX: 50,
                posY: 84,
                opacity: 1,
                fadeIn: 0.25,
                fadeOut: 0.25,
              });
              const overlayPreset = OVERLAY_ELEMENT_PRESETS[0];
              if (overlayPreset) {
                handleAddOverlayPreset({
                  ...overlayPreset,
                  label: brandKit.name,
                  accentColor: brandKit.colors.accent,
                });
              }
              setStatusMessage(`Applied Brand Kit "${brandKit.name}" lower-third & overlay.`);
            }}
          >
            <Sparkles size={13} />
            <span style={{ fontSize: '0.72rem', marginLeft: 4 }}>Brand</span>
          </button>

          <button
            id="cut-captions-styler-btn"
            type="button"
            className="vn-top-btn"
            title="Import & style .srt / .vtt captions"
            onClick={() => setShowSubtitleModal(true)}
          >
            <Subtitles size={13} />
            <span style={{ fontSize: '0.72rem', marginLeft: 4 }}>Captions</span>
          </button>

          {activePage === 'edit' && (
            <>
              <button
                id="cut-toolbar-toggle-left"
                type="button"
                className={`vn-top-btn ${!leftCollapsed ? 'active' : ''}`}
                title={leftCollapsed ? 'Show Media Library' : 'Hide Media Library'}
                onClick={() => setLeftCollapsed((v) => !v)}
              >
                {leftCollapsed ? <PanelLeftOpen size={13} /> : <PanelLeftClose size={13} />}
              </button>
              <button
                id="cut-toolbar-toggle-right"
                type="button"
                className={`vn-top-btn ${!rightCollapsed ? 'active' : ''}`}
                title={rightCollapsed ? 'Show Inspector' : 'Hide Inspector'}
                onClick={() => setRightCollapsed((v) => !v)}
              >
                {rightCollapsed ? <PanelRightOpen size={13} /> : <PanelRightClose size={13} />}
              </button>
            </>
          )}
          <button
            id="cut-dark-mode-toggle"
            type="button"
            className="vn-top-btn"
            title="Toggle Dark / Light Workspace"
            onClick={() => patchPersisted({ darkMode: !darkMode })}
          >
            {darkMode ? <Moon size={13} /> : <Sun size={13} />}
          </button>
          <button
            id="cut-shortcuts-btn"
            type="button"
            className={`vn-top-btn ${showShortcutsModal ? 'active' : ''}`}
            title="Keyboard Shortcuts (?)"
            aria-label="Keyboard Shortcuts"
            onClick={() => setShowShortcutsModal((v) => !v)}
          >
            <HelpCircle size={13} />
          </button>
          <div className="studio-handoff-anchor">
            <button
              id="cut-handoff-menu-btn"
              type="button"
              className={`vn-top-btn labeled ${handoffMenuOpen ? 'active' : ''}`}
              title="Send current frame to Photo, Canvas, or Drive"
              aria-expanded={handoffMenuOpen}
              onClick={() => setHandoffMenuOpen((v) => !v)}
            >
              <Send size={12} />
              <span>Send to</span>
              <ChevronDown size={11} />
            </button>
            {handoffMenuOpen && (
              <div
                className="studio-handoff-menu"
                role="menu"
                onMouseLeave={() => setHandoffMenuOpen(false)}
              >
                <div className="studio-handoff-menu-head">
                  Cross-App Handoff (Zero Download)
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
                    <strong>Send Frame to Photo</strong>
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
                    <strong>Use Frame in Canvas</strong>
                    <small>Set playhead frame as thumbnail background</small>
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
                      {DRIVE_API_ENDPOINT ? 'Upload frame to R2' : 'drive.gleedwave.ai hook'}
                    </small>
                  </span>
                </button>
              </div>
            )}
          </div>
          <button
            id="cut-export-btn"
            type="button"
            className="vn-export-btn"
            disabled={isBusy}
            onClick={() => {
              if (activePage === 'deliver') {
                void executeDeliverJob(deliver);
              } else {
                handleSwitchPage('deliver');
              }
            }}
          >
            <Rocket size={13} />
            <span>{activePage === 'deliver' ? 'Render Now' : 'Export'}</span>
          </button>
        </div>
      </header>

      {/* Main Active Resolve Page Area */}
      <div className="cut-nle-root">
        {activePage === 'media' && (
          <MediaPoolView
            mediaBin={mediaBin}
            importing={importingMedia}
            generatingSampleId={generatingSampleId}
            onTriggerImport={() => mediaInputRef.current?.click()}
            onDropFiles={(files) => void registerFilesToBin(files, false)}
            onGenerateSample={(sampleId) => void handleGenerateSample(sampleId, false)}
            onAddToTimeline={(asset) => {
              addAssetToTimeline(asset);
              handleSwitchPage('edit');
            }}
            onDeleteAsset={(assetId) => {
              const target = mediaBinMapRef.current.get(assetId);
              if (target) {
                URL.revokeObjectURL(target.url);
                mediaBinMapRef.current.delete(assetId);
              }
              setMediaBin((prev) => prev.filter((a) => a.id !== assetId));
            }}
          />
        )}

        {/* EDIT PAGE: VN-Style 3-Column Upper Workspace */}
        {activePage === 'edit' && (
          <div className="cut-upper-flex">
            {!leftCollapsed && (
              <>
                <VnMediaLibrary
                  width={leftWidth}
                  activeTab={libraryTab}
                  onChangeTab={setLibraryTab}
                  mediaBin={mediaBin}
                  importingMedia={importingMedia}
                  generatingSampleId={generatingSampleId}
                  titlePresets={TITLE_PRESETS}
                  transitionPresets={TRANSITION_PRESETS}
                  activeTargetV1={gradingTargetV1}
                  activeBrandKit={activeBrandKit}
                  playhead={playhead}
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
                  onStatus={setStatusMessage}
                  onOpenRecorder={() => setRecorderOpen(true)}
                  onTriggerImport={() => mediaInputRef.current?.click()}
                  onGenerateSample={(id) => void handleGenerateSample(id, true)}
                  onAddAssetToTimeline={addAssetToTimeline}
                  onAddOverlayPreset={handleAddOverlayPreset}
                  onAddTitlePreset={handleAddTitlePreset}
                  onDropBrandLogo={handleDropBrandLogo}
                  onAddBrandIntroCard={handleAddBrandIntroCard}
                  onApplyTransition={(kind, duration, label) => {
                    if (!gradingTargetV1) return;
                    patchV1Clip(
                      gradingTargetV1.id,
                      { transitionIn: kind, transitionDuration: duration },
                      true,
                    );
                    setStatusMessage(`Applied ${label} to ${gradingTargetV1.name}.`);
                  }}
                />
                <div
                  className="cut-splitter-v"
                  onPointerDown={(e) => startSplitterDrag(e, 'left')}
                  title="Drag to resize Media Library"
                />
              </>
            )}

            <ProgramViewer
              videoRef={videoRef}
              imageRef={imageRef}
              activeV1Clip={activeV1Clip}
              activeV1Asset={activeV1Asset}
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
                !isTrackAudible('V1', channels) ||
                Boolean(activeV1Clip?.audioDetached)
              }
              playhead={playhead}
              totalDuration={totalDuration}
              shuttleRate={shuttleRate}
              safeGuides={safeGuides}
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
              hideTransport
              viewerZoom={viewerZoom}
              onChangeViewerZoom={setViewerZoom}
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
              onToggleSafeGuides={() =>
                patchPersisted({ safeGuides: !safeGuides })
              }
              onSelectTextOverlay={(id) => {
                setSelectedKeys([clipKey('T1', id)]);
                setInspectorTab('text');
              }}
              onDragTextOverlay={(id, posX, posY) =>
                patchT1Clip(id, { posX, posY })
              }
              onResizeTextOverlay={(id, fontSize) =>
                patchT1Clip(id, { fontSize })
              }
              onEditTextOverlay={(id, text) => patchT1Clip(id, { text })}
              onSelectOverlayElement={(id) => {
                setSelectedKeys([clipKey('O1', id)]);
                setInspectorTab('text');
              }}
              onDragOverlayElement={(id, posX, posY) =>
                patchO1Clip(id, { posX, posY })
              }
            />

            {!rightCollapsed && (
              <div
                className="cut-splitter-v"
                onPointerDown={(e) => startSplitterDrag(e, 'right')}
                title="Drag to resize Context Inspector"
              />
            )}

            <VnInspectorPanel
              width={rightWidth}
              collapsed={rightCollapsed}
              activeTab={inspectorTab}
              onChangeTab={setInspectorTab}
              onToggleCollapse={() => setRightCollapsed((v) => !v)}
              selectedV1={selectedV1}
              targetV1={gradingTargetV1}
              selectedAudio={selectedAudioPair}
              targetVoiceAudio={targetVoiceAudio}
              selectedT1={selectedT1}
              selectedO1={selectedO1}
              linkToggleState={linkToggleState}
              transformMode={transformMode}
              sharedColorPresets={sharedColorPresets}
              activeBrandKit={activeBrandKit}
              titlePresets={TITLE_PRESETS}
              onToggleLinkSelected={handleToggleLinkSelected}
              onToggleTransformMode={() => setTransformMode((v) => !v)}
              onPatchV1={patchV1Clip}
              onPatchV1Color={patchV1Color}
              onPatchV1Transform={patchV1Transform}
              onPatchAudio={patchAudioClip}
              onPatchT1={patchT1Clip}
              onPatchO1={patchO1Clip}
              onApplyVoiceEffect={handleApplyVoiceEffect}
              onApplySharedColorPreset={handleApplySharedColorPreset}
              onChangePresetIntensity={handleChangePresetIntensity}
              onImportCubeFile={(file) => void handleImportCubeFile(file)}
              onSaveCurrentColorPreset={handleSaveCurrentColorPreset}
              onDeleteCustomColorPreset={handleDeleteCustomColorPreset}
              onDropBrandLogo={handleDropBrandLogo}
              onAddBrandIntroCard={handleAddBrandIntroCard}
              onFreezeFrame={() => void handleFreezeFrame()}
              onOpenColorPage={() => handleSwitchPage('color')}
              onStatus={setStatusMessage}
            />
          </div>
        )}

        {/* COLOR PAGE: Live Viewer + Live Scopes + 3-Way Lift/Gamma/Gain Wheels */}
        {activePage === 'color' && (
          <div className="cut-color-page">
            <div className="cut-color-top">
              <ProgramViewer
                videoRef={videoRef}
                imageRef={imageRef}
                activeV1Clip={colorDisplayClip}
                activeV1Asset={colorDisplayAsset}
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
                  !isTrackAudible('V1', channels) ||
                  Boolean(colorDisplayClip?.audioDetached)
                }
                playhead={playhead}
                totalDuration={totalDuration}
                shuttleRate={shuttleRate}
                safeGuides={safeGuides}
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
                viewerZoom={viewerZoom}
                onChangeViewerZoom={setViewerZoom}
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
                onToggleSafeGuides={() =>
                  patchPersisted({ safeGuides: !safeGuides })
                }
                onSelectTextOverlay={(id) => setSelectedKeys([clipKey('T1', id)])}
                onDragTextOverlay={(id, posX, posY) =>
                  patchT1Clip(id, { posX, posY })
                }
                onResizeTextOverlay={(id, fontSize) =>
                  patchT1Clip(id, { fontSize })
                }
                onEditTextOverlay={(id, text) => patchT1Clip(id, { text })}
                onSelectOverlayElement={(id) =>
                  setSelectedKeys([clipKey('O1', id)])
                }
                onDragOverlayElement={(id, posX, posY) =>
                  patchO1Clip(id, { posX, posY })
                }
              />

              <aside className="cut-scopes-panel" aria-label="Live Video Scopes">
                <div className="cut-inspector-head">
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                    <Activity size={13} color="#38bdf8" /> Scopes
                  </span>
                  <div style={{ display: 'flex', gap: 3 }}>
                    {(
                      [
                        ['waveform', 'Wave'],
                        ['parade', 'Parade'],
                        ['vectorscope', 'Vector'],
                      ] as const
                    ).map(([id, label]) => (
                      <button
                        key={id}
                        id={`scope-mode-${id}`}
                        type="button"
                        className={`cut-micro-btn ${scopeMode === id ? 'active' : ''}`}
                        onClick={() => setScopeMode(id)}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="cut-scope-canvas-wrap">
                  <canvas
                    ref={scopeCanvasRef}
                    width={310}
                    height={196}
                    className="cut-scope-canvas"
                    aria-label={`Live ${scopeMode} video scope`}
                  />
                </div>

                <div
                  style={{
                    padding: '0 10px 10px',
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    fontSize: '0.7rem',
                    opacity: 0.72,
                  }}
                >
                  <span>
                    Target:{' '}
                    <strong>{gradingTargetV1 ? gradingTargetV1.name : 'Reference Bars'}</strong>
                  </span>
                  {gradingTargetV1 && (
                    <button
                      id="color-reset-all-btn"
                      type="button"
                      className="cut-micro-btn"
                      onClick={() => {
                        pushHistory(currentSnapshot());
                        patchV1Color(
                          gradingTargetV1.id,
                          structuredClone(DEFAULT_COLOR_GRADE),
                        );
                      }}
                    >
                      <RotateCcw size={11} /> Reset Grade
                    </button>
                  )}
                </div>
              </aside>
            </div>

            <div className="cut-color-deck">
              <div className="cut-wheels-row">
                <ColorWheel
                  id="wheel-lift"
                  label="Lift (Shadows)"
                  value={gradingTargetV1?.color.lift ?? DEFAULT_COLOR_GRADE.lift}
                  onChange={(lift) =>
                    gradingTargetV1 && patchV1Color(gradingTargetV1.id, { lift })
                  }
                />
                <ColorWheel
                  id="wheel-gamma"
                  label="Gamma (Midtones)"
                  value={gradingTargetV1?.color.gamma ?? DEFAULT_COLOR_GRADE.gamma}
                  onChange={(gamma) =>
                    gradingTargetV1 && patchV1Color(gradingTargetV1.id, { gamma })
                  }
                />
                <ColorWheel
                  id="wheel-gain"
                  label="Gain (Highlights)"
                  value={gradingTargetV1?.color.gain ?? DEFAULT_COLOR_GRADE.gain}
                  onChange={(gain) =>
                    gradingTargetV1 && patchV1Color(gradingTargetV1.id, { gain })
                  }
                />
              </div>

              <div className="cut-primary-sliders">
                {(
                  [
                    ['exposure', 'Exposure', -2, 2, 0.05, 'EV'],
                    ['contrast', 'Contrast', 50, 160, 1, '%'],
                    ['saturation', 'Saturation', 0, 200, 1, '%'],
                    ['temperature', 'Temp', -100, 100, 1, ''],
                    ['tint', 'Tint', -100, 100, 1, ''],
                    ['highlights', 'Highlights', -100, 100, 1, ''],
                    ['shadows', 'Shadows', -100, 100, 1, ''],
                    ['vignette', 'Vignette', 0, 100, 1, '%'],
                  ] as const
                ).map(([field, label, min, max, step, unit]) => {
                  const val =
                    gradingTargetV1?.color[field] ?? DEFAULT_COLOR_GRADE[field];
                  return (
                    <label key={field} className="control-row">
                      <span className="control-label-row">
                        <span>{label}</span>
                        <span className="mono">
                          {field === 'exposure' ? val.toFixed(2) : val}
                          {unit}
                        </span>
                      </span>
                      <input
                        id={`color-slider-${field}`}
                        type="range"
                        min={min}
                        max={max}
                        step={step}
                        value={val}
                        disabled={!gradingTargetV1}
                        onChange={(e) =>
                          gradingTargetV1 &&
                          patchV1Color(gradingTargetV1.id, {
                            [field]: Number(e.target.value),
                          })
                        }
                        className="range-input"
                      />
                    </label>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* AUDIO PAGE */}
        {activePage === 'audio' && (
          <AudioMixerView
            channels={channels}
            meterLevels={meterLevels}
            onUpdateChannel={updateChannel}
            onResetMixer={() =>
              patchPersisted({ channels: structuredClone(DEFAULT_AUDIO_CHANNELS) })
            }
          />
        )}

        {/* DELIVER PAGE */}
        {activePage === 'deliver' && (
          <DeliverView
            projectName={projectName}
            settings={deliver}
            aspectRatio={aspectRatio}
            reframeMode={reframeMode}
            totalDuration={totalDuration}
            v1Count={v1Clips.length}
            a1Count={a1Clips.length}
            a2Count={a2Clips.length}
            t1Count={t1Clips.length}
            captionCount={(captionCues ?? []).length}
            isolated={isolated}
            ffmpegStatus={ffmpegStatus}
            progress={progress}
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
          />
        )}

        {/* DaVinci Resolve–Style Middle Action Toolbar + Multi-Track Timeline */}
        {showTimeline && (
          <>
            <div
              className="cut-splitter-h"
              onPointerDown={(e) => startSplitterDrag(e, 'timeline')}
              title="Drag to resize timeline height"
            />
            <MagneticTimeline
              height={timelineHeight}
              v1Clips={v1Clips}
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
              tool={timelineTool}
              snapEnabled={snapEnabled}
              magneticRipple={magneticRipple}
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
              onToggleT1Visible={() => patchPersisted({ t1Visible: !t1Visible })}
              onToggleO1Visible={() => patchPersisted({ o1Visible: !o1Visible })}
              onToggleMuteTrack={(track) =>
                updateChannel(track, { muted: !channels[track].muted })
              }
              onSelectKeys={(keys) => {
                setSelectedKeys(keys);
                if (keys.length === 1) {
                  if (keys[0].startsWith('T1:') || keys[0].startsWith('O1:')) {
                    setInspectorTab('text');
                  }
                }
              }}
              onSplitAtTime={handleSplitAtTime}
              onDeleteSelected={handleDeleteSelected}
              onDuplicateSelected={handleDuplicateSelected}
              onAddMarker={handleAddMarker}
              onAddQuickText={() => handleAddTitlePreset(TITLE_PRESETS[0].clip)}
              onAddQuickOverlay={() =>
                handleAddOverlayPreset(OVERLAY_ELEMENT_PRESETS[0])
              }
              onQuickAddVideo={() => {
                setLibraryTab('media');
                setLeftCollapsed(false);
              }}
              onQuickAddAudio={() => {
                setLibraryTab('audio');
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
              onDropAssetOnLane={(assetId, track, time) => {
                const asset = mediaBinMapRef.current.get(assetId);
                if (!asset) return;
                if (track === 'V1' && asset.kind === 'audio') return;
                if ((track === 'A1' || track === 'A2') && asset.kind !== 'audio') return;
                addAssetToTimeline(asset, track, time);
              }}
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
            />
          </>
        )}

        {/* DaVinci Resolve–Style Bottom Page Switcher */}
        <nav className="cut-resolve-switcher" aria-label="Workspace Pages">
          {(
            [
              ['media', 'Media', FolderOpen],
              ['edit', 'Edit', Scissors],
              ['color', 'Color', Palette],
              ['audio', 'Audio', Sliders],
              ['deliver', 'Deliver', Rocket],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              id={`cut-page-tab-${id}`}
              type="button"
              className={`cut-resolve-tab ${activePage === id ? 'active' : ''}`}
              onClick={() => handleSwitchPage(id)}
            >
              <Icon size={15} />
              <span>{label}</span>
            </button>
          ))}
        </nav>
      </div>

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

      <RecorderModal
        open={recorderOpen}
        onClose={() => setRecorderOpen(false)}
        onSaveRecording={handleSaveRecording}
        onAddRecordedAssetToTimeline={(asset) => {
          addAssetToTimeline(asset);
          setActivePage('edit');
          setRecorderOpen(false);
          showCutToast(`Added "${asset.name}" to V1 timeline.`);
        }}
      />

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

      {cutToast && (
        <div className="studio-handoff-toast" role="status">
          {cutToast}
        </div>
      )}
    </div>
  );
}
