import {
  useEffect,
  useRef,
  useState,
  useCallback,
  useMemo,
  type ChangeEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { FFmpeg } from '@ffmpeg/ffmpeg';
import {
  FolderOpen,
  Scissors,
  Palette,
  Sliders,
  Rocket,
  Moon,
  Sun,
  Undo2,
  Redo2,
  Cpu,
  Upload,
  Sparkles,
  Plus,
  Film,
  Music,
  Image as ImageIcon,
  Type,
  Wand2,
  RotateCcw,
  Loader2,
  Activity,
} from 'lucide-react';
import { EditorToolbar } from '../components/EditorToolbar';
import { useStudioProject } from '../utils/projectStore';
import {
  CUT_SCHEMA_VERSION,
  DEFAULT_AUDIO_CHANNELS,
  DEFAULT_COLOR_GRADE,
  DEFAULT_CUT_PERSISTED_STATE,
  DEFAULT_T1_CLIPS,
  DEFAULT_TRANSFORM,
  DELIVER_PRESETS,
  type AudioChannelState,
  type AudioClip,
  type ClipColorGrade,
  type ClipTransform,
  type CutPageTab,
  type CutPersistedState,
  type DeliverQueueItem,
  type DeliverSettings,
  type MediaAsset,
  type ScopeMode,
  type TextClip,
  type TimelineMarker,
  type TimelineSnapshot,
  type TimelineTool,
  type TrackId,
  type TransitionKind,
  type VideoClip,
  clipKey,
  computeFadeMultiplier,
  dbToGain,
  fmtShortTime,
  makeId,
  normalizeCutPersistedState,
} from '../cut/types';
import {
  createMediaAssetFromBlob,
  generateSampleAudioBlob,
  generateSampleVideoBlob,
} from '../cut/mediaUtils';
import { renderVideoScope } from '../cut/colorUtils';
import { loadSelfHostedFfmpeg, runDeliverExport } from '../cut/ffmpegExport';
import { ColorWheel } from '../cut/ColorWheel';
import { MediaPoolView } from '../cut/MediaPoolView';
import { AudioMixerView } from '../cut/AudioMixerView';
import { DeliverView } from '../cut/DeliverView';
import { ProgramViewer } from '../cut/ProgramViewer';
import { MagneticTimeline } from '../cut/MagneticTimeline';

type EditBinTab = 'media' | 'titles' | 'transitions' | 'effects';

const TITLE_PRESETS: {
  label: string;
  desc: string;
  clip: Omit<TextClip, 'id' | 'track' | 'start'>;
}[] = [
  {
    label: 'Lower Third',
    desc: 'Dual-line editorial lower third',
    clip: {
      text: 'Alex Rivera',
      subtitle: 'Creative Director · Gleedwave',
      duration: 3.2,
      color: '#ffffff',
      bgColor: 'rgba(15, 23, 42, 0.84)',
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
    label: 'Center Hero Title',
    desc: 'Bold widescreen opening title',
    clip: {
      text: 'STUDIO CUT PRO',
      subtitle: 'Shot & Graded Locally',
      duration: 3,
      color: '#ffffff',
      bgColor: 'rgba(37, 99, 235, 0.86)',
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
    label: 'Top Chapter Slate',
    desc: 'Minimal chapter badge at top',
    clip: {
      text: 'ACT I · PRODUCTION',
      duration: 3,
      color: '#e0f2fe',
      bgColor: 'rgba(2, 6, 23, 0.72)',
      fontSize: 18,
      position: 'top',
      posX: 50,
      posY: 14,
      opacity: 0.96,
      fadeIn: 0.2,
      fadeOut: 0.2,
    },
  },
  {
    label: 'Clean Subtitle',
    desc: 'Centered bottom caption bar',
    clip: {
      text: 'Color graded in DaVinci-style scopes',
      duration: 3.4,
      color: '#f8fafc',
      bgColor: 'rgba(2, 6, 23, 0.66)',
      fontSize: 22,
      position: 'bottom',
      posX: 50,
      posY: 88,
      opacity: 1,
      fadeIn: 0.15,
      fadeOut: 0.15,
    },
  },
];

const TRANSITION_PRESETS: {
  kind: TransitionKind;
  label: string;
  desc: string;
  duration: number;
}[] = [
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

const LOOK_PRESETS: {
  name: string;
  desc: string;
  patch: Partial<ClipColorGrade>;
}[] = [
  {
    name: 'Teal & Orange Cinema',
    desc: 'Warm highlights, cool shadows',
    patch: {
      lift: { r: -0.25, g: 0.04, b: 0.3, y: -0.05 },
      gamma: { r: 0.05, g: 0, b: -0.04, y: 0 },
      gain: { r: 0.28, g: 0.08, b: -0.22, y: 0.05 },
      contrast: 114,
      saturation: 115,
      vignette: 26,
    },
  },
  {
    name: 'Crisp Studio Rec.709',
    desc: 'Balanced punchy daylight',
    patch: {
      lift: { r: 0, g: 0, b: 0, y: -0.02 },
      gamma: { r: 0, g: 0, b: 0, y: 0.04 },
      gain: { r: 0.04, g: 0.04, b: 0.04, y: 0.06 },
      contrast: 108,
      saturation: 108,
      vignette: 8,
    },
  },
  {
    name: 'Noir Monochrome',
    desc: 'High-contrast B&W film look',
    patch: {
      lift: { r: 0, g: 0, b: 0, y: -0.1 },
      gamma: { r: 0, g: 0, b: 0, y: 0 },
      gain: { r: 0, g: 0, b: 0, y: 0.14 },
      contrast: 132,
      saturation: 0,
      vignette: 42,
    },
  },
  {
    name: 'Warm Golden Hour',
    desc: 'Soft sunset glow',
    patch: {
      temperature: 42,
      tint: 8,
      exposure: 0.15,
      contrast: 106,
      saturation: 118,
      vignette: 18,
    },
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
  low: BiquadFilterNode;
  mid: BiquadFilterNode;
  high: BiquadFilterNode;
  pan: StereoPannerNode;
  gain: GainNode;
  analyser: AnalyserNode;
}

export default function CutPage() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const audioA1Ref = useRef<HTMLAudioElement | null>(null);
  const audioA2Ref = useRef<HTMLAudioElement | null>(null);
  const scopeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const ffmpegRef = useRef<FFmpeg | null>(null);
  const mediaBinMapRef = useRef<Map<string, MediaAsset>>(new Map());
  const sampleVideoCountRef = useRef(0);
  const activeVideoUrlRef = useRef<string | null>(null);
  const activeA1UrlRef = useRef<string | null>(null);
  const activeA2UrlRef = useRef<string | null>(null);
  const dragSnapshotRef = useRef<TimelineSnapshot | null>(null);

  // Web Audio graph refs for Fairlight live peak meters & 3-band EQ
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
      return `${s.t1Clips.length} titles · ${s.deliver.presetId}`;
    },
  });

  const [activePage, setActivePage] = useState<CutPageTab>('edit');
  const [editBinTab, setEditBinTab] = useState<EditBinTab>('media');
  const [scopeMode, setScopeMode] = useState<ScopeMode>('parade');
  const [timelineTool, setTimelineTool] = useState<TimelineTool>('select');

  // Resizable splitter sizes
  const [leftWidth, setLeftWidth] = useState(258);
  const [rightWidth, setRightWidth] = useState(286);
  const [timelineHeight, setTimelineHeight] = useState(236);

  const [mediaBin, setMediaBin] = useState<MediaAsset[]>([]);
  const [v1Clips, setV1Clips] = useState<VideoClip[]>([]);
  const [a1Clips, setA1Clips] = useState<AudioClip[]>([]);
  const [a2Clips, setA2Clips] = useState<AudioClip[]>([]);
  const [selectedKeys, setSelectedKeys] = useState<string[]>([
    clipKey('T1', DEFAULT_T1_CLIPS[0].id),
  ]);

  const [past, setPast] = useState<TimelineSnapshot[]>([]);
  const [future, setFuture] = useState<TimelineSnapshot[]>([]);

  const [playhead, setPlayhead] = useState(0);
  const [shuttleRate, setShuttleRate] = useState(0); // 0 paused, +-1/2/4

  const [meterLevels, setMeterLevels] = useState<
    Record<'V1' | 'A1' | 'A2' | 'MASTER', number>
  >({ V1: 0, A1: 0, A2: 0, MASTER: 0 });

  const [importingMedia, setImportingMedia] = useState(false);
  const [generatingSample, setGeneratingSample] = useState(false);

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
    t1Visible,
    t1Clips,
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

  // Clean up object URLs & Web Audio context on unmount
  useEffect(() => {
    const map = mediaBinMapRef.current;
    return () => {
      map.forEach((asset) => URL.revokeObjectURL(asset.url));
      map.clear();
      void audioCtxRef.current?.close();
    };
  }, []);

  const mediaBinById = useMemo(
    () => new Map((mediaBin ?? []).map((asset) => [asset.id, asset])),
    [mediaBin],
  );

  const currentSnapshot = useCallback(
    (): TimelineSnapshot => ({
      v1Clips: v1Clips ?? [],
      a1Clips: a1Clips ?? [],
      a2Clips: a2Clips ?? [],
      t1Clips: t1Clips ?? [],
      markers: markers ?? [],
    }),
    [v1Clips, a1Clips, a2Clips, t1Clips, markers],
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
    return Math.max(8, Number(Math.max(mV1, mA1, mA2, mT1).toFixed(2)));
  }, [v1Clips, a1Clips, a2Clips, t1Clips]);

  const activeV1Clip = useMemo(
    () =>
      v1Clips.find(
        (c) => playhead >= c.start && playhead < c.start + c.duration,
      ) ?? null,
    [v1Clips, playhead],
  );

  const activeA1Clip = useMemo(
    () =>
      a1Clips.find(
        (c) => playhead >= c.start && playhead < c.start + c.duration,
      ) ?? null,
    [a1Clips, playhead],
  );

  const activeA2Clip = useMemo(
    () =>
      a2Clips.find(
        (c) => playhead >= c.start && playhead < c.start + c.duration,
      ) ?? null,
    [a2Clips, playhead],
  );

  const activeT1Clips = useMemo(() => {
    if (!t1Visible) return [];
    return t1Clips.filter(
      (c) => playhead >= c.start && playhead <= c.start + c.duration,
    );
  }, [t1Visible, t1Clips, playhead]);

  const activeV1Asset = activeV1Clip
    ? mediaBinById.get(activeV1Clip.mediaId) ?? null
    : null;

  // Currently selected single clip for Edit / Color Inspector
  const singleSelectedKey = selectedKeys.length === 1 ? selectedKeys[0] : null;
  const selectedV1 =
    singleSelectedKey?.startsWith('V1:')
      ? v1Clips.find((c) => clipKey('V1', c.id) === singleSelectedKey) ?? null
      : null;
  const selectedA1 =
    singleSelectedKey?.startsWith('A1:')
      ? a1Clips.find((c) => clipKey('A1', c.id) === singleSelectedKey) ?? null
      : null;
  const selectedA2 =
    singleSelectedKey?.startsWith('A2:')
      ? a2Clips.find((c) => clipKey('A2', c.id) === singleSelectedKey) ?? null
      : null;
  const selectedT1 =
    singleSelectedKey?.startsWith('T1:')
      ? t1Clips.find((c) => clipKey('T1', c.id) === singleSelectedKey) ?? null
      : null;

  // Color grading target: selected V1 clip, or active V1 under playhead, or first V1 clip
  const gradingTargetV1 = selectedV1 ?? activeV1Clip ?? v1Clips[0] ?? null;

  // Wire Web Audio 3-Band EQ + Pan + Gain + AnalyserNode lazily when audio plays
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
        const low = ctx.createBiquadFilter();
        low.type = 'lowshelf';
        low.frequency.value = 120;
        const mid = ctx.createBiquadFilter();
        mid.type = 'peaking';
        mid.frequency.value = 1000;
        mid.Q.value = 1;
        const high = ctx.createBiquadFilter();
        high.type = 'highshelf';
        high.frequency.value = 8000;
        const pan = ctx.createStereoPanner();
        const gain = ctx.createGain();
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;

        source.connect(low);
        low.connect(mid);
        mid.connect(high);
        high.connect(pan);
        pan.connect(gain);
        gain.connect(analyser);
        analyser.connect(ctx.destination);

        audioNodesRef.current[track] = { low, mid, high, pan, gain, analyser };
      } catch {
        // Ignore if element was already attached.
      }
    };

    wireTrack('A1', audioA1Ref.current);
    wireTrack('A2', audioA2Ref.current);
  }, []);

  // Push Fairlight EQ / Pan / Gain parameters to live Web Audio nodes
  useEffect(() => {
    for (const track of ['A1', 'A2'] as const) {
      const nodes = audioNodesRef.current[track];
      const ch = channels[track];
      if (!nodes || !ch) continue;
      nodes.low.gain.value = ch.eqLow;
      nodes.mid.gain.value = ch.eqMid;
      nodes.high.gain.value = ch.eqHigh;
      nodes.pan.pan.value = ch.pan;
      nodes.gain.gain.value = isTrackAudible(track, channels)
        ? Math.min(2.5, dbToGain(ch.gainDb))
        : 0;
    }
  }, [channels]);

  // Sync <video>, A1 <audio>, and A2 <audio> to playhead, shuttleRate, speed, reverse, and Fairlight mixer
  useEffect(() => {
    const isPlaying = shuttleRate !== 0;
    const isForwardNormal = shuttleRate > 0;

    // V1 video sync
    const video = videoRef.current;
    if (video) {
      const v1Audible = isTrackAudible('V1', channels);
      video.muted = !v1Audible || shuttleRate < 0;
      if (activeV1Clip && activeV1Clip.kind === 'video' && activeV1Asset) {
        if (activeVideoUrlRef.current !== activeV1Asset.url) {
          activeVideoUrlRef.current = activeV1Asset.url;
          video.src = activeV1Asset.url;
        }
        const localTime = Math.max(0, playhead - activeV1Clip.start);
        const fade = computeFadeMultiplier(
          localTime,
          activeV1Clip.duration,
          activeV1Clip.fadeIn,
          activeV1Clip.fadeOut,
        );
        const chGain = dbToGain(channels.V1.gainDb);
        video.volume = Math.max(0, Math.min(1, activeV1Clip.volume * chGain * fade));

        const srcSpan = activeV1Clip.duration * activeV1Clip.speed;
        const targetSrc = activeV1Clip.reverse
          ? Math.max(
              activeV1Clip.sourceStart,
              activeV1Clip.sourceStart + srcSpan - localTime * activeV1Clip.speed,
            )
          : Math.min(
              activeV1Clip.sourceDuration,
              activeV1Clip.sourceStart + localTime * activeV1Clip.speed,
            );

        if (isForwardNormal && !activeV1Clip.reverse) {
          video.playbackRate = Math.max(
            0.25,
            Math.min(4, activeV1Clip.speed * shuttleRate),
          );
          if (Math.abs(video.currentTime - targetSrc) > 0.2) {
            try {
              video.currentTime = targetSrc;
            } catch {
              // Wait for metadata.
            }
          }
          if (video.paused) void video.play().catch(() => {});
        } else {
          if (!video.paused) video.pause();
          if (Math.abs(video.currentTime - targetSrc) > 0.04) {
            try {
              video.currentTime = targetSrc;
            } catch {
              // Wait for metadata.
            }
          }
        }
      } else if (!video.paused) {
        video.pause();
      }
    }

    // A1 & A2 audio sync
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
          el.playbackRate = Math.max(0.25, Math.min(4, clip.speed * Math.max(1, shuttleRate)));
          const targetSrc = Math.min(
            clip.sourceDuration,
            clip.sourceStart + localTime * clip.speed,
          );
          if (Math.abs(el.currentTime - targetSrc) > 0.22) {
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
  }, [
    activeV1Clip,
    activeV1Asset,
    activeA1Clip,
    activeA2Clip,
    playhead,
    shuttleRate,
    channels,
    mediaBinById,
  ]);

  // Master shuttle playback clock (supports forward +1/+2/+4 and reverse -1/-2/-4!)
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
          setShuttleRate(0);
          return totalDuration;
        }
        if (next <= 0) {
          setShuttleRate(0);
          return 0;
        }
        return next;
      });
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [shuttleRate, totalDuration]);

  // Live Color Scopes rendering loop (runs when Color page is active!)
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
    // Redraw once more after short delay for seeked video frames
    const settleTimer = window.setTimeout(draw, 140);
    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(settleTimer);
    };
  }, [activePage, scopeMode, gradingTargetV1, activeV1Clip, playhead, shuttleRate]);

  // Fairlight Peak Meter polling loop (Web Audio AnalyserNode + waveform fallback)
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
        const rel = Math.max(0, Math.min(0.99, (playhead - clip.start) / Math.max(0.1, clip.duration)));
        const idx = Math.floor(rel * asset.waveform.length);
        return Math.min(1, asset.waveform[idx] * clip.volume * dbToGain(channels[track].gainDb));
      };

      const a1Lvl = sampleWavePeak(activeA1Clip, 'A1');
      const a2Lvl = sampleWavePeak(activeA2Clip, 'A2');
      const v1Lvl =
        isPlaying && activeV1Clip && activeV1Clip.kind === 'video' && isTrackAudible('V1', channels)
          ? Math.min(1, (0.28 + 0.16 * Math.abs(Math.sin(playhead * 9))) * activeV1Clip.volume * dbToGain(channels.V1.gainDb))
          : 0;
      const masterLvl = Math.min(1, Math.max(v1Lvl, a1Lvl, a2Lvl) * 1.05);

      setMeterLevels({ V1: v1Lvl, A1: a1Lvl, A2: a2Lvl, MASTER: masterLvl });
    }, 80);
    return () => window.clearInterval(interval);
  }, [activePage, shuttleRate, activeV1Clip, activeA1Clip, activeA2Clip, playhead, channels, mediaBinById]);

  // Add MediaAsset to timeline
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
      };
      setV1Clips((prev) => {
        const next = [...prev, clip];
        return magneticRipple ? packMagneticV1(next) : next;
      });
      setSelectedKeys([clipKey('V1', clip.id)]);
      setStatusMessage(`Added "${asset.name}" to V1.`);
    },
    [a1Clips, a2Clips, v1Clips, magneticRipple, currentSnapshot, pushHistory],
  );

  const registerFilesToBin = useCallback(
    async (files: File[], autoAddToTimeline = true) => {
      if (files.length === 0) return;
      setImportingMedia(true);
      try {
        for (const file of files) {
          setStatusMessage(`Analyzing ${file.name}…`);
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

  const handleGenerateSampleVideo = async () => {
    try {
      setGeneratingSample(true);
      sampleVideoCountRef.current += 1;
      const idx = sampleVideoCountRef.current;
      setStatusMessage(`Generating 4s cinema sample clip #${idx}…`);
      const blob = await generateSampleVideoBlob(idx);
      const asset = await createMediaAssetFromBlob(
        blob,
        `cinema-clip-${idx}.webm`,
        'video',
      );
      mediaBinMapRef.current.set(asset.id, asset);
      setMediaBin((prev) => [asset, ...prev]);
      addAssetToTimeline(asset);
    } catch (err) {
      setStatusMessage(
        err instanceof Error ? err.message : 'Unable to generate sample video.',
      );
    } finally {
      setGeneratingSample(false);
    }
  };

  const handleGenerateSampleAudio = async () => {
    try {
      setGeneratingSample(true);
      setStatusMessage('Synthesizing 5s stereo audio bed & waveform…');
      const blob = generateSampleAudioBlob();
      const asset = await createMediaAssetFromBlob(
        blob,
        'fairlight-synth-bed.wav',
        'audio',
      );
      mediaBinMapRef.current.set(asset.id, asset);
      setMediaBin((prev) => [asset, ...prev]);
      addAssetToTimeline(asset, 'A1');
    } finally {
      setGeneratingSample(false);
    }
  };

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
      setStatusMessage(`Inserted "${clip.text}" on T1.`);
    },
    [playhead, t1Clips, currentSnapshot, pushHistory, patchPersisted],
  );

  // Split at time (Blade tool click OR S / B shortcut)
  const handleSplitAtTime = useCallback(
    (splitTime: number, specific?: { track: TrackId; id: string }) => {
      const minSlice = 0.2;
      const targets = specific
        ? new Set([clipKey(specific.track, specific.id)])
        : new Set(selectedKeys);
      const hasSel = targets.size > 0;
      let didSplit = false;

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
            out.push({ ...c, duration: leftDur });
            out.push({
              ...c,
              id: makeId('v1'),
              name: `${c.name} (2)`,
              start: Number(splitTime.toFixed(2)),
              duration: rightDur,
              transitionIn: 'none',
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
          const ok = hasSel
            ? targets.has(clipKey(track, c.id))
            : splitTime > c.start + minSlice && splitTime < c.start + c.duration - minSlice;
          const off = splitTime - c.start;
          if (ok && off > minSlice && off < c.duration - minSlice) {
            didSplit = true;
            const leftDur = Number(off.toFixed(2));
            const rightDur = Number((c.duration - leftDur).toFixed(2));
            out.push({ ...c, duration: leftDur });
            out.push({
              ...c,
              id: makeId(track.toLowerCase()),
              name: `${c.name} (2)`,
              start: Number(splitTime.toFixed(2)),
              duration: rightDur,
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

      const nextV1 = splitV1(v1Clips);
      const nextA1 = splitAudio(a1Clips, 'A1');
      const nextA2 = splitAudio(a2Clips, 'A2');
      const nextT1 = splitT1(t1Clips);

      if (!didSplit) {
        setStatusMessage('Place playhead inside a clip to blade/split.');
        return;
      }
      pushHistory(currentSnapshot());
      setV1Clips(nextV1);
      setA1Clips(nextA1);
      setA2Clips(nextA2);
      patchPersisted({ t1Clips: nextT1 });
      setStatusMessage(`Bladed clip(s) at ${fmtShortTime(splitTime)}.`);
    },
    [
      selectedKeys,
      v1Clips,
      a1Clips,
      a2Clips,
      t1Clips,
      currentSnapshot,
      pushHistory,
      patchPersisted,
    ],
  );

  const handleDeleteSelected = useCallback(() => {
    if (selectedKeys.length === 0) return;
    const toRemove = new Set(selectedKeys);
    pushHistory(currentSnapshot());
    setV1Clips((prev) => {
      const remaining = prev.filter((c) => !toRemove.has(clipKey('V1', c.id)));
      return magneticRipple ? packMagneticV1(remaining) : remaining;
    });
    setA1Clips((prev) => prev.filter((c) => !toRemove.has(clipKey('A1', c.id))));
    setA2Clips((prev) => prev.filter((c) => !toRemove.has(clipKey('A2', c.id))));
    patchPersisted({
      t1Clips: t1Clips.filter((c) => !toRemove.has(clipKey('T1', c.id))),
    });
    setSelectedKeys([]);
    setStatusMessage(`Deleted ${toRemove.size} clip(s).`);
  }, [selectedKeys, magneticRipple, t1Clips, currentSnapshot, pushHistory, patchPersisted]);

  const handleDuplicateSelected = useCallback(() => {
    if (selectedKeys.length !== 1) return;
    const [track, id] = selectedKeys[0].split(':') as [TrackId, string];
    pushHistory(currentSnapshot());
    if (track === 'V1') {
      const orig = v1Clips.find((c) => c.id === id);
      if (!orig) return;
      const copy: VideoClip = {
        ...orig,
        id: makeId('v1'),
        name: `${orig.name} Copy`,
        start: Number((orig.start + orig.duration).toFixed(2)),
        transform: { ...orig.transform },
        color: structuredClone(orig.color),
      };
      setV1Clips((prev) => {
        const next = [...prev, copy];
        return magneticRipple ? packMagneticV1(next) : next;
      });
      setSelectedKeys([clipKey('V1', copy.id)]);
    } else if (track === 'A1' || track === 'A2') {
      const list = track === 'A1' ? a1Clips : a2Clips;
      const orig = list.find((c) => c.id === id);
      if (!orig) return;
      const copy: AudioClip = {
        ...orig,
        id: makeId(track.toLowerCase()),
        name: `${orig.name} Copy`,
        start: Number((orig.start + orig.duration).toFixed(2)),
      };
      if (track === 'A1') setA1Clips((p) => [...p, copy]);
      else setA2Clips((p) => [...p, copy]);
      setSelectedKeys([clipKey(track, copy.id)]);
    } else if (track === 'T1') {
      const orig = t1Clips.find((c) => c.id === id);
      if (!orig) return;
      const copy: TextClip = {
        ...orig,
        id: makeId('t1'),
        start: Number((orig.start + orig.duration + 0.2).toFixed(2)),
      };
      patchPersisted({ t1Clips: [...t1Clips, copy] });
      setSelectedKeys([clipKey('T1', copy.id)]);
    }
  }, [
    selectedKeys,
    v1Clips,
    a1Clips,
    a2Clips,
    t1Clips,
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
      label: `Marker ${markers.length + 1}`,
      color: '#f59e0b',
    };
    patchPersisted({ markers: [...markers, marker] });
    setStatusMessage(`Dropped marker at ${fmtShortTime(playhead)}.`);
  }, [playhead, markers, currentSnapshot, pushHistory, patchPersisted]);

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

  // Full NLE Keyboard Shortcuts: Space, J/K/L, Left/Right, A, B, S, N, M, Shift+Z, Del, Cmd/Ctrl+Z
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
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
    handleUndo,
    handleRedo,
    handleFitZoom,
    handleTogglePlay,
    handleShuttle,
    handleStepFrame,
    handleSplitAtTime,
    playhead,
    patchPersisted,
    snapEnabled,
    handleAddMarker,
    selectedKeys,
    handleDeleteSelected,
  ]);

  // Clip mutators for Inspector & Color Grading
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
        t1Clips: t1Clips.map((c) => (c.id === id ? { ...c, ...patch } : c)),
      });
    },
    [t1Clips, patchPersisted],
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
        setLeftWidth(Math.max(190, Math.min(380, startVal + (mv.clientX - startX))));
      } else if (kind === 'right') {
        setRightWidth(Math.max(220, Math.min(420, startVal - (mv.clientX - startX))));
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

  // Self-hosted FFmpeg.wasm loader & Deliver job execution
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
            prev.map((q) =>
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
          channels,
          settings: jobSettings,
          selectedV1Clip: selectedV1 ?? activeV1Clip ?? v1Clips[0] ?? null,
          onStatus: setStatusMessage,
          onProgress: (pct) => {
            setProgress(pct);
            if (jobId) {
              setQueue((prev) =>
                prev.map((q) => (q.id === jobId ? { ...q, progress: pct } : q)),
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
            prev.map((q) =>
              q.id === jobId
                ? {
                    ...q,
                    status: 'done',
                    progress: 100,
                    outputUrl: outUrl,
                    outputName: outName,
                    outputBytes: res.blob.size,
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
          };
          setQueue((prev) => [immediateItem, ...prev]);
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
            prev.map((q) =>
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
      channels,
      selectedV1,
      activeV1Clip,
      projectName,
    ],
  );

  const handleAddQueueJob = () => {
    const meta = DELIVER_PRESETS[deliver.presetId];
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
    setQueue((prev) => [item, ...prev]);
  };

  const handleRenderAllQueue = async () => {
    const pending = queue.filter((q) => q.status === 'queued');
    for (const job of pending) {
      const preset = DELIVER_PRESETS[job.presetId];
      await executeDeliverJob(
        {
          presetId: job.presetId,
          width: preset.width,
          height: preset.height,
          fps: job.fps,
          bitrateKbps: job.bitrateKbps,
          burnTextOverlays: deliver.burnTextOverlays,
        },
        job.id,
      );
    }
  };

  const isBusy = ffmpegStatus === 'loading' || ffmpegStatus === 'processing';
  const showTimeline =
    activePage === 'edit' || activePage === 'color' || activePage === 'audio';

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

      {/* Compact Top NLE Toolbar */}
      <EditorToolbar
        toolId="cut"
        toolLabel="Cut"
        projectName={projectName}
        onProjectNameChange={setProjectName}
        saveStatus={saveStatus}
        badge={
          <span
            className={`chip ${ffmpegStatus === 'ready' ? 'chip-live' : 'chip-shell'}`}
          >
            <Cpu size={12} />
            {ffmpegStatus === 'ready'
              ? 'ffmpeg Ready'
              : ffmpegStatus === 'loading'
                ? 'Loading WASM…'
                : ffmpegStatus === 'processing'
                  ? `Rendering ${progress}%`
                  : 'ffmpeg Standby'}
          </span>
        }
        actions={
          <>
            <button
              id="cut-dark-mode-toggle"
              type="button"
              className={`btn btn-sm ${darkMode ? 'btn-active' : ''}`}
              title="Toggle Dark Grading Mode"
              onClick={() => patchPersisted({ darkMode: !darkMode })}
            >
              {darkMode ? <Moon size={13} /> : <Sun size={13} />}
              {darkMode ? 'Grading Dark' : 'Light Glass'}
            </button>
            <button
              id="cut-undo-btn"
              type="button"
              className="btn btn-sm"
              title="Undo (Cmd/Ctrl+Z)"
              onClick={handleUndo}
              disabled={past.length === 0}
            >
              <Undo2 size={13} /> Undo
            </button>
            <button
              id="cut-redo-btn"
              type="button"
              className="btn btn-sm"
              title="Redo (Cmd/Ctrl+Shift+Z)"
              onClick={handleRedo}
              disabled={future.length === 0}
            >
              <Redo2 size={13} /> Redo
            </button>
          </>
        }
        exportId="cut-export-btn"
        exportLabel={activePage === 'deliver' ? 'Render Now' : 'Deliver'}
        onExport={() => {
          if (activePage === 'deliver') {
            void executeDeliverJob(deliver);
          } else {
            setActivePage('deliver');
          }
        }}
        exportDisabled={isBusy}
      />

      {/* Main Active Resolve Page Area */}
      <div className="cut-nle-root">
        {activePage === 'media' && (
          <MediaPoolView
            mediaBin={mediaBin}
            importing={importingMedia}
            generating={generatingSample}
            onTriggerImport={() => mediaInputRef.current?.click()}
            onDropFiles={(files) => void registerFilesToBin(files, false)}
            onGenerateSampleVideo={() => void handleGenerateSampleVideo()}
            onGenerateSampleAudio={() => void handleGenerateSampleAudio()}
            onAddToTimeline={(asset) => {
              addAssetToTimeline(asset);
              setActivePage('edit');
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

        {activePage === 'edit' && (
          <div className="cut-upper-flex">
            {/* Left Resizable Browser: Media / Titles / Transitions / Effects */}
            <aside
              className="cut-bin-panel"
              style={{ width: leftWidth }}
              aria-label="Edit Media, Titles, Transitions, and Effects Browser"
            >
              <div className="cut-panel-tabs four" role="tablist">
                {(
                  [
                    ['media', 'Media', FolderOpen],
                    ['titles', 'Titles', Type],
                    ['transitions', 'Trans', Wand2],
                    ['effects', 'Looks', Palette],
                  ] as const
                ).map(([id, label, Icon]) => (
                  <button
                    key={id}
                    id={`edit-bin-${id}`}
                    type="button"
                    role="tab"
                    aria-selected={editBinTab === id}
                    className={`cut-panel-tab ${editBinTab === id ? 'active' : ''}`}
                    onClick={() => setEditBinTab(id)}
                  >
                    <Icon size={12} /> {label}
                  </button>
                ))}
              </div>

              <div className="cut-bin-body">
                {editBinTab === 'media' && (
                  <>
                    <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                      <button
                        id="cut-import-btn"
                        type="button"
                        className="cut-nle-btn primary"
                        style={{ flex: 1 }}
                        onClick={() => mediaInputRef.current?.click()}
                        disabled={importingMedia}
                      >
                        {importingMedia ? (
                          <Loader2 size={12} className="spin" />
                        ) : (
                          <Upload size={12} />
                        )}
                        Import
                      </button>
                      <button
                        id="cut-sample-btn"
                        type="button"
                        className="cut-nle-btn"
                        style={{ flex: 1 }}
                        onClick={() => void handleGenerateSampleVideo()}
                        disabled={generatingSample}
                      >
                        {generatingSample ? (
                          <Loader2 size={12} className="spin" />
                        ) : (
                          <Sparkles size={12} />
                        )}
                        Sample Vid
                      </button>
                      <button
                        id="cut-sample-audio-btn"
                        type="button"
                        className="cut-nle-btn"
                        style={{ width: '100%' }}
                        onClick={() => void handleGenerateSampleAudio()}
                        disabled={generatingSample}
                      >
                        <Music size={12} /> + 5s Synth Audio Bed (A1)
                      </button>
                    </div>

                    {mediaBin.length === 0 ? (
                      <div className="cut-bin-empty">
                        Drag clips from disk or click <strong>Sample Vid</strong> to
                        populate V1 with real filmstrip thumbnails.
                      </div>
                    ) : (
                      <div className="cut-bin-grid">
                        {mediaBin.map((asset) => (
                          <div
                            key={asset.id}
                            className="cut-bin-card"
                            draggable
                            onDragStart={(e) =>
                              e.dataTransfer.setData(
                                'text/gleedwave-asset-id',
                                asset.id,
                              )
                            }
                            title="Drag onto timeline or click + to insert"
                          >
                            <div className="cut-bin-thumb">
                              {asset.kind === 'audio' ? (
                                <div className="cut-media-wave-preview">
                                  {asset.waveform.slice(0, 26).map((pk, idx) => (
                                    <span
                                      key={idx}
                                      style={{
                                        flex: 1,
                                        height: `${Math.max(14, Math.round(pk * 100))}%`,
                                        background: '#2dd4bf',
                                        borderRadius: 2,
                                      }}
                                    />
                                  ))}
                                </div>
                              ) : asset.thumbnails[0] ? (
                                <img src={asset.thumbnails[0]} alt={asset.name} />
                              ) : (
                                <Film size={18} color="#64748b" />
                              )}
                              <button
                                type="button"
                                className="cut-bin-add"
                                onClick={() => addAssetToTimeline(asset)}
                                aria-label={`Add ${asset.name}`}
                              >
                                <Plus size={12} />
                              </button>
                              <span className="cut-bin-dur">
                                {fmtShortTime(asset.duration)}
                              </span>
                            </div>
                            <div className="cut-bin-meta">
                              {asset.kind === 'video' ? (
                                <Film size={11} color="#3b82f6" />
                              ) : asset.kind === 'image' ? (
                                <ImageIcon size={11} color="#14b8a6" />
                              ) : (
                                <Music size={11} color="#2dd4bf" />
                              )}
                              <span className="cut-bin-name">{asset.name}</span>
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </>
                )}

                {editBinTab === 'titles' &&
                  TITLE_PRESETS.map((tpl) => (
                    <button
                      key={tpl.label}
                      type="button"
                      className="cut-text-preset"
                      onClick={() => handleAddTitlePreset(tpl.clip)}
                    >
                      <div>
                        <div style={{ fontSize: '0.78rem', fontWeight: 650 }}>
                          {tpl.label}
                        </div>
                        <div style={{ fontSize: '0.68rem', opacity: 0.7 }}>
                          {tpl.desc}
                        </div>
                      </div>
                      <Plus size={13} color="#3b82f6" />
                    </button>
                  ))}

                {editBinTab === 'transitions' && (
                  <>
                    <div style={{ fontSize: '0.7rem', opacity: 0.72 }}>
                      Select a V1 clip, then click to apply an entrance transition:
                    </div>
                    {TRANSITION_PRESETS.map((tr) => (
                      <button
                        key={tr.kind}
                        id={`cut-trans-${tr.kind}`}
                        type="button"
                        className={`cut-text-preset ${gradingTargetV1?.transitionIn === tr.kind ? 'active-preset' : ''}`}
                        disabled={!gradingTargetV1}
                        onClick={() => {
                          if (!gradingTargetV1) return;
                          patchV1Clip(
                            gradingTargetV1.id,
                            {
                              transitionIn: tr.kind,
                              transitionDuration: tr.duration,
                            },
                            true,
                          );
                          setStatusMessage(`Applied ${tr.label} to ${gradingTargetV1.name}.`);
                        }}
                      >
                        <div>
                          <div style={{ fontSize: '0.78rem', fontWeight: 650 }}>
                            {tr.label}
                          </div>
                          <div style={{ fontSize: '0.68rem', opacity: 0.7 }}>
                            {tr.desc}
                          </div>
                        </div>
                        <Wand2 size={13} color="#3b82f6" />
                      </button>
                    ))}
                  </>
                )}

                {editBinTab === 'effects' && (
                  <>
                    <div style={{ fontSize: '0.7rem', opacity: 0.72 }}>
                      One-click color looks applied live to selected V1 clip:
                    </div>
                    {LOOK_PRESETS.map((look) => (
                      <button
                        key={look.name}
                        type="button"
                        className="cut-text-preset"
                        disabled={!gradingTargetV1}
                        onClick={() => {
                          if (!gradingTargetV1) return;
                          pushHistory(currentSnapshot());
                          patchV1Color(gradingTargetV1.id, {
                            ...DEFAULT_COLOR_GRADE,
                            ...look.patch,
                          });
                          setStatusMessage(`Applied "${look.name}" look.`);
                        }}
                      >
                        <div>
                          <div style={{ fontSize: '0.78rem', fontWeight: 650 }}>
                            {look.name}
                          </div>
                          <div style={{ fontSize: '0.68rem', opacity: 0.7 }}>
                            {look.desc}
                          </div>
                        </div>
                        <Palette size={13} color="#3b82f6" />
                      </button>
                    ))}
                  </>
                )}
              </div>
            </aside>

            <div
              className="cut-splitter-v"
              onPointerDown={(e) => startSplitterDrag(e, 'left')}
              title="Drag to resize left browser"
            />

            {/* Center Program Viewer */}
            <ProgramViewer
              videoRef={videoRef}
              imageRef={imageRef}
              activeV1Clip={activeV1Clip}
              activeV1Asset={activeV1Asset}
              activeT1Clips={activeT1Clips}
              v1ClipsCount={v1Clips.length}
              v1Muted={!isTrackAudible('V1', channels)}
              playhead={playhead}
              totalDuration={totalDuration}
              shuttleRate={shuttleRate}
              safeGuides={safeGuides}
              aspect9x16={deliver.presetId === 'shorts-9x16'}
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
            />

            <div
              className="cut-splitter-v"
              onPointerDown={(e) => startSplitterDrag(e, 'right')}
              title="Drag to resize inspector"
            />

            {/* Right Contextual Inspector (Transform, Speed/Reverse, Opacity, Fades, Crop, Titles) */}
            <aside
              className="cut-inspector-panel"
              style={{ width: rightWidth }}
              aria-label="Clip Inspector"
            >
              <div className="cut-inspector-head">
                <span>Inspector</span>
                {selectedV1 && (
                  <button
                    type="button"
                    className="cut-micro-btn"
                    title="Reset transform & speed"
                    onClick={() =>
                      patchV1Clip(
                        selectedV1.id,
                        {
                          speed: 1,
                          reverse: false,
                          opacity: 1,
                          volume: 1,
                          fadeIn: 0,
                          fadeOut: 0,
                          transform: { ...DEFAULT_TRANSFORM },
                        },
                        true,
                      )
                    }
                  >
                    <RotateCcw size={11} />
                  </button>
                )}
              </div>

              <div className="cut-inspector-body">
                {selectedV1 ? (
                  <>
                    <section className="inspector-section">
                      <h2 className="inspector-title">Transform &amp; Composite</h2>
                      <label className="control-row">
                        <span className="control-label-row">
                          <span>Scale</span>
                          <span className="mono">
                            {Math.round(selectedV1.transform.scale * 100)}%
                          </span>
                        </span>
                        <input
                          id="insp-scale"
                          type="range"
                          min={0.25}
                          max={2.5}
                          step={0.05}
                          value={selectedV1.transform.scale}
                          onChange={(e) =>
                            patchV1Transform(selectedV1.id, {
                              scale: Number(e.target.value),
                            })
                          }
                          className="range-input"
                        />
                      </label>

                      <div className="segmented-grid">
                        <label className="control-row">
                          <span className="control-label-row">
                            <span>Pos X</span>
                            <span className="mono">{selectedV1.transform.posX}%</span>
                          </span>
                          <input
                            type="range"
                            min={-50}
                            max={50}
                            value={selectedV1.transform.posX}
                            onChange={(e) =>
                              patchV1Transform(selectedV1.id, {
                                posX: Number(e.target.value),
                              })
                            }
                            className="range-input"
                          />
                        </label>
                        <label className="control-row">
                          <span className="control-label-row">
                            <span>Pos Y</span>
                            <span className="mono">{selectedV1.transform.posY}%</span>
                          </span>
                          <input
                            type="range"
                            min={-50}
                            max={50}
                            value={selectedV1.transform.posY}
                            onChange={(e) =>
                              patchV1Transform(selectedV1.id, {
                                posY: Number(e.target.value),
                              })
                            }
                            className="range-input"
                          />
                        </label>
                      </div>

                      <div className="segmented-grid">
                        <label className="control-row">
                          <span className="control-label-row">
                            <span>Rotation</span>
                            <span className="mono">{selectedV1.transform.rotation}°</span>
                          </span>
                          <input
                            type="range"
                            min={-180}
                            max={180}
                            value={selectedV1.transform.rotation}
                            onChange={(e) =>
                              patchV1Transform(selectedV1.id, {
                                rotation: Number(e.target.value),
                              })
                            }
                            className="range-input"
                          />
                        </label>
                        <label className="control-row">
                          <span className="control-label-row">
                            <span>Opacity</span>
                            <span className="mono">
                              {Math.round(selectedV1.opacity * 100)}%
                            </span>
                          </span>
                          <input
                            type="range"
                            min={0}
                            max={1}
                            step={0.02}
                            value={selectedV1.opacity}
                            onChange={(e) =>
                              patchV1Clip(selectedV1.id, {
                                opacity: Number(e.target.value),
                              })
                            }
                            className="range-input"
                          />
                        </label>
                      </div>
                    </section>

                    <section className="inspector-section">
                      <h2 className="inspector-title">Crop</h2>
                      <div className="segmented-grid">
                        {(
                          [
                            ['cropLeft', 'Left'],
                            ['cropRight', 'Right'],
                            ['cropTop', 'Top'],
                            ['cropBottom', 'Bottom'],
                          ] as const
                        ).map(([field, label]) => (
                          <label key={field} className="control-row">
                            <span className="control-label-row">
                              <span>{label}</span>
                              <span className="mono">
                                {selectedV1.transform[field]}%
                              </span>
                            </span>
                            <input
                              type="range"
                              min={0}
                              max={45}
                              value={selectedV1.transform[field]}
                              onChange={(e) =>
                                patchV1Transform(selectedV1.id, {
                                  [field]: Number(e.target.value),
                                })
                              }
                              className="range-input"
                            />
                          </label>
                        ))}
                      </div>
                    </section>

                    <section className="inspector-section">
                      <h2 className="inspector-title">Retime &amp; Fades</h2>
                      <label className="control-row">
                        <span className="control-label-row">
                          <span>Speed</span>
                          <span className="mono">{selectedV1.speed.toFixed(2)}x</span>
                        </span>
                        <input
                          id="insp-speed"
                          type="range"
                          min={0.25}
                          max={4}
                          step={0.05}
                          value={selectedV1.speed}
                          onChange={(e) =>
                            patchV1Clip(selectedV1.id, {
                              speed: Number(e.target.value),
                            })
                          }
                          className="range-input"
                        />
                      </label>

                      {selectedV1.kind === 'video' && (
                        <label
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: 8,
                            fontSize: '0.76rem',
                            cursor: 'pointer',
                          }}
                        >
                          <input
                            id="insp-reverse"
                            type="checkbox"
                            checked={selectedV1.reverse}
                            onChange={(e) =>
                              patchV1Clip(
                                selectedV1.id,
                                { reverse: e.target.checked },
                                true,
                              )
                            }
                          />
                          <span>Reverse Playback</span>
                        </label>
                      )}

                      <div className="segmented-grid">
                        <label className="control-row">
                          <span className="control-label-row">
                            <span>Fade In</span>
                            <span className="mono">{selectedV1.fadeIn.toFixed(1)}s</span>
                          </span>
                          <input
                            type="range"
                            min={0}
                            max={Math.min(3, selectedV1.duration / 2)}
                            step={0.1}
                            value={selectedV1.fadeIn}
                            onChange={(e) =>
                              patchV1Clip(selectedV1.id, {
                                fadeIn: Number(e.target.value),
                              })
                            }
                            className="range-input"
                          />
                        </label>
                        <label className="control-row">
                          <span className="control-label-row">
                            <span>Fade Out</span>
                            <span className="mono">{selectedV1.fadeOut.toFixed(1)}s</span>
                          </span>
                          <input
                            type="range"
                            min={0}
                            max={Math.min(3, selectedV1.duration / 2)}
                            step={0.1}
                            value={selectedV1.fadeOut}
                            onChange={(e) =>
                              patchV1Clip(selectedV1.id, {
                                fadeOut: Number(e.target.value),
                              })
                            }
                            className="range-input"
                          />
                        </label>
                      </div>
                    </section>
                  </>
                ) : selectedA1 || selectedA2 ? (
                  (() => {
                    const clip = (selectedA1 ?? selectedA2)!;
                    const trk = selectedA1 ? 'A1' : 'A2';
                    return (
                      <section className="inspector-section">
                        <h2 className="inspector-title">
                          {trk} Audio · {clip.name}
                        </h2>
                        <label className="control-row">
                          <span className="control-label-row">
                            <span>Clip Volume</span>
                            <span className="mono">{Math.round(clip.volume * 100)}%</span>
                          </span>
                          <input
                            type="range"
                            min={0}
                            max={2}
                            step={0.05}
                            value={clip.volume}
                            onChange={(e) =>
                              patchAudioClip(trk, clip.id, {
                                volume: Number(e.target.value),
                              })
                            }
                            className="range-input"
                          />
                        </label>
                        <label className="control-row">
                          <span className="control-label-row">
                            <span>Speed</span>
                            <span className="mono">{clip.speed.toFixed(2)}x</span>
                          </span>
                          <input
                            type="range"
                            min={0.5}
                            max={2}
                            step={0.05}
                            value={clip.speed}
                            onChange={(e) =>
                              patchAudioClip(trk, clip.id, {
                                speed: Number(e.target.value),
                              })
                            }
                            className="range-input"
                          />
                        </label>
                        <div className="segmented-grid">
                          <label className="control-row">
                            <span className="control-label-row">
                              <span>Fade In</span>
                              <span className="mono">{clip.fadeIn.toFixed(1)}s</span>
                            </span>
                            <input
                              type="range"
                              min={0}
                              max={3}
                              step={0.1}
                              value={clip.fadeIn}
                              onChange={(e) =>
                                patchAudioClip(trk, clip.id, {
                                  fadeIn: Number(e.target.value),
                                })
                              }
                              className="range-input"
                            />
                          </label>
                          <label className="control-row">
                            <span className="control-label-row">
                              <span>Fade Out</span>
                              <span className="mono">{clip.fadeOut.toFixed(1)}s</span>
                            </span>
                            <input
                              type="range"
                              min={0}
                              max={3}
                              step={0.1}
                              value={clip.fadeOut}
                              onChange={(e) =>
                                patchAudioClip(trk, clip.id, {
                                  fadeOut: Number(e.target.value),
                                })
                              }
                              className="range-input"
                            />
                          </label>
                        </div>
                      </section>
                    );
                  })()
                ) : selectedT1 ? (
                  <section className="inspector-section">
                    <h2 className="inspector-title">T1 Title &amp; Lower Third</h2>
                    <label className="control-row">
                      <span className="control-label-row">Headline</span>
                      <input
                        id="cut-t1-text-input"
                        type="text"
                        className="cut-nle-input"
                        value={selectedT1.text}
                        onChange={(e) =>
                          patchT1Clip(selectedT1.id, { text: e.target.value })
                        }
                      />
                    </label>
                    <label className="control-row">
                      <span className="control-label-row">Subtitle (Optional)</span>
                      <input
                        type="text"
                        className="cut-nle-input"
                        value={selectedT1.subtitle ?? ''}
                        onChange={(e) =>
                          patchT1Clip(selectedT1.id, { subtitle: e.target.value })
                        }
                      />
                    </label>
                    <div style={{ fontSize: '0.7rem', opacity: 0.7 }}>
                      Tip: Drag the title directly inside the Program Viewer to reposition.
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                      <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: '0.74rem' }}>
                        <span>Ink</span>
                        <input
                          type="color"
                          value={selectedT1.color}
                          onChange={(e) =>
                            patchT1Clip(selectedT1.id, { color: e.target.value })
                          }
                        />
                      </label>
                      <label className="control-row" style={{ flex: 1 }}>
                        <span className="control-label-row">
                          <span>Size</span>
                          <span className="mono">{selectedT1.fontSize}px</span>
                        </span>
                        <input
                          type="range"
                          min={16}
                          max={56}
                          value={selectedT1.fontSize}
                          onChange={(e) =>
                            patchT1Clip(selectedT1.id, {
                              fontSize: Number(e.target.value),
                            })
                          }
                          className="range-input"
                        />
                      </label>
                    </div>
                  </section>
                ) : (
                  <div className="cut-bin-empty">
                    Select any clip on V1, A1, A2, or T1 to inspect Transform,
                    Crop, Speed, Reverse, Transitions, or Title styling.
                  </div>
                )}
              </div>
            </aside>
          </div>
        )}

        {/* COLOR PAGE: Live Viewer + Live Scopes + 3-Way Lift/Gamma/Gain Wheels + Grading Sliders */}
        {activePage === 'color' && (
          <div className="cut-color-page">
            <div className="cut-color-top">
              <ProgramViewer
                videoRef={videoRef}
                imageRef={imageRef}
                activeV1Clip={activeV1Clip}
                activeV1Asset={activeV1Asset}
                activeT1Clips={activeT1Clips}
                v1ClipsCount={v1Clips.length}
                v1Muted={!isTrackAudible('V1', channels)}
                playhead={playhead}
                totalDuration={totalDuration}
                shuttleRate={shuttleRate}
                safeGuides={safeGuides}
                aspect9x16={deliver.presetId === 'shorts-9x16'}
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
              />

              {/* Live Video Scopes Panel */}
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

                <div style={{ padding: '0 10px 10px', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.7rem', opacity: 0.72 }}>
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

            {/* Bottom Color Grading Deck: Lift / Gamma / Gain Wheels + Primary Sliders */}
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

        {/* AUDIO PAGE: Fairlight Vertical Channel Mixer */}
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

        {/* DELIVER PAGE: Presets + Render Queue + Self-Hosted FFmpeg.wasm */}
        {activePage === 'deliver' && (
          <DeliverView
            projectName={projectName}
            settings={deliver}
            totalDuration={totalDuration}
            v1Count={v1Clips.length}
            a1Count={a1Clips.length}
            a2Count={a2Clips.length}
            t1Count={t1Clips.length}
            isolated={isolated}
            ffmpegStatus={ffmpegStatus}
            progress={progress}
            statusMessage={statusMessage}
            lastLog={lastLog}
            queue={queue}
            onChangeSettings={(next) => patchPersisted({ deliver: next })}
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

        {/* Horizontal Resizable Splitter + Shared Magnetic Timeline */}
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
              channels={channels}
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
                if (next) setV1Clips((prev) => packMagneticV1(prev));
              }}
              onToggleT1Visible={() => patchPersisted({ t1Visible: !t1Visible })}
              onToggleMuteTrack={(track) =>
                updateChannel(track, { muted: !channels[track].muted })
              }
              onSelectKeys={setSelectedKeys}
              onSplitAtTime={handleSplitAtTime}
              onDeleteSelected={handleDeleteSelected}
              onDuplicateSelected={handleDuplicateSelected}
              onAddMarker={handleAddMarker}
              onAddQuickText={() => handleAddTitlePreset(TITLE_PRESETS[0].clip)}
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
              onUpdateClipTiming={(track, clipId, patch) => {
                if (track === 'V1') {
                  setV1Clips((prev) =>
                    prev.map((c) => (c.id === clipId ? { ...c, ...patch } : c)),
                  );
                } else if (track === 'A1') {
                  setA1Clips((prev) =>
                    prev.map((c) => (c.id === clipId ? { ...c, ...patch } : c)),
                  );
                } else if (track === 'A2') {
                  setA2Clips((prev) =>
                    prev.map((c) => (c.id === clipId ? { ...c, ...patch } : c)),
                  );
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
                    setV1Clips((prev) => packMagneticV1(prev));
                  }
                }
                dragSnapshotRef.current = null;
              }}
            />
          </>
        )}

        {/* DaVinci Resolve-Style Bottom Page Switcher Bar */}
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
              onClick={() => setActivePage(id)}
            >
              <Icon size={15} />
              <span>{label}</span>
            </button>
          ))}
        </nav>
      </div>
    </div>
  );
}
