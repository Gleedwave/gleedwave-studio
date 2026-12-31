import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Home,
  Maximize2,
  Minimize2,
  Download,
  Play,
  Pause,
  SkipBack,
  SkipForward,
  Repeat,
  Sparkles,
  Sliders,
  Volume2,
  Type,
  RotateCcw,
  Layers,
  Undo2,
  Redo2,
  Trash2,
  Video,
  ChevronDown,
  ChevronRight,
} from 'lucide-react';
import type {
  CutDragPayload,
  EasingType,
  EffectLayerConfig,
  EffectLayerPreset,
  Keyframe,
  PlaybackQuality,
  TimelineState,
  TitleOverlayState,
  TrackId,
  TrackKind,
  Transform,
} from '../cut-v2/core/schema.ts';
import {
  AddClipCommand,
  AddEffectLayerCommand,
  AddTrackCommand,
  ApplyClipTransitionCommand,
  CommandStack,
  DEFAULT_TITLE_OVERLAY_STATE,
  DuplicateClipCommand,
  DuplicateMultipleClipsCommand,
  FreezeFrameCommand,
  LinkClipsCommand,
  MoveClipCommand,
  MoveMultipleClipsCommand,
  NestClipsCommand,
  PasteClipAttributesCommand,
  RemoveClipCommand,
  RemoveEffectLayerCommand,
  RemoveMultipleClipsCommand,
  RemoveTrackCommand,
  ReorderTrackCommand,
  RippleDeleteClipCommand,
  RollTrimCommand,
  SetClipAudioFadeCommand,
  SetClipSpeedCommand,
  SetVideoDenoiseCommand,
  SetVoiceDenoiseCommand,
  SlipClipCommand,
  SplitClipCommand,
  TrimClipCommand,
  UnlinkClipsCommand,
  UpdateEffectLayerCommand,
  UpdateTitleOverlayCommand,
  UpdateTrackSettingsCommand,
  createProTimelineState,
} from '../cut-v2/core/commands.ts';
import type {
  ClipSelectionRef,
  CopiedClipAttributes,
  TimelineCommand,
  TrackSettingsPatch,
} from '../cut-v2/core/commands.ts';
import {
  EFFECT_LAYER_PRESET_LABELS,
  createDefaultEffectConfig,
  evaluateActiveEffectLayers,
} from '../cut-v2/core/effectLayers.ts';
import { evaluateTransform } from '../cut-v2/compositor/keyframes.ts';
import { DEFAULT_CHROMA_KEY } from '../cut-v2/compositor/chromaKey.ts';
import type { ChromaKeyParams } from '../cut-v2/compositor/chromaKey.ts';
import { applyMask } from '../cut-v2/compositor/masks.ts';
import type { MaskParams, MaskShape } from '../cut-v2/compositor/masks.ts';
import { DEFAULT_VIDEO_DENOISE, createWebGLRenderer } from '../cut-v2/compositor/webglRenderer.ts';
import type { VideoFrameRenderer } from '../cut-v2/compositor/webglRenderer.ts';
import { parseCubeLut } from '../cut-v2/color/lutParser.ts';
import type { ParsedLut } from '../cut-v2/color/lutParser.ts';
import { DEFAULT_COLOR_GRADE } from '../cut-v2/color/colorPipeline.ts';
import type { ColorGrade } from '../cut-v2/color/colorPipeline.ts';
import { computeVideoScopes } from '../cut-v2/color/scopes.ts';
import type { VideoScopesResult } from '../cut-v2/color/scopes.ts';
import {
  DEFAULT_AUDIO_STRIP,
  createChannelStrip,
  disposeChannelStrip,
  updateAudioStrip,
} from '../cut-v2/audio/channelStrip.ts';
import type { AudioStrip, ChannelStripNodes } from '../cut-v2/audio/channelStrip.ts';
import {
  DEFAULT_VOICE_DENOISE,
  createVoiceDenoiseEngine,
} from '../cut-v2/audio/voiceDenoise.ts';
import type { VoiceDenoiseEngine, VoiceDenoiseStatus } from '../cut-v2/audio/voiceDenoise.ts';
import {
  LOUDNESS_TARGETS,
  computeTargetGainDb,
  measureLoudness,
} from '../cut-v2/audio/lufsMeter.ts';
import { extractWaveformPeaks } from '../cut-v2/audio/waveforms.ts';
import {
  formatSrt,
  formatVtt,
  getActiveCue,
  parseCaptions,
} from '../cut-v2/graphics/captions.ts';
import {
  createWhisperWorkerAdapter,
  extractMono16kPcmFromUrl,
  resampleMonoPcm,
} from '../cut-v2/graphics/whisperAdapter.ts';
import type {
  WhisperProgressEvent,
  WhisperWorkerAdapter,
} from '../cut-v2/graphics/whisperAdapter.ts';
import {
  TITLE_PRESETS,
  createTitleFromPreset,
  evaluateTitleAnimation,
} from '../cut-v2/graphics/titleTemplates.ts';
import type { TitlePresetId } from '../cut-v2/graphics/titleTemplates.ts';
import {
  BUILTIN_LUTS,
  SAMPLE_STOCK_MEDIA,
  synthesizeSampleAudioPcm,
} from '../cut-v2/media/sampleLibrary.ts';
import { ScopesCanvas } from '../cut-v2/ui/ScopesCanvas.tsx';
import { WaveformCanvas } from '../cut-v2/ui/WaveformCanvas.tsx';
import { ExportDialog } from '../cut-v2/ui/ExportDialog.tsx';
import { ProLeftPanels } from '../cut-v2/ui/ProLeftPanels.tsx';
import type { MediaPoolItem } from '../cut-v2/ui/ProLeftPanels.tsx';
import { TimelineDock } from '../cut-v2/ui/TimelineDock.tsx';
import type { TimelineToolMode } from '../cut-v2/ui/TimelineDock.tsx';
import { AudioMixerPanel } from '../cut-v2/ui/AudioMixerPanel.tsx';

type InspectorTab = 'video' | 'color' | 'vfx' | 'audio' | 'graphics';
type MaskShapeType = MaskShape['type'];

const DEMO_DURATION_MS = 10_000;
const PREVIEW_W = 960;
const PREVIEW_H = 540;

const DEFAULT_SRT = [
  '1',
  '00:00:00,400 --> 00:00:03,400',
  'Welcome to Gleedwave Cut v2',
  'Real-time color, scopes & LUFS',
  '',
  '2',
  '00:00:03,800 --> 00:00:06,900',
  'Keyframe transforms & .cube LUTs',
  'running natively in the browser',
  '',
  '3',
  '00:00:07,200 --> 00:00:09,600',
  'Export MP4, WebM, WAV + SRT/VTT',
].join('\n');

function createDemoAudioPcm(durationSec: number, sampleRate: number): Float32Array {
  const len = Math.round(durationSec * sampleRate);
  const buf = new Float32Array(len);
  for (let i = 0; i < len; i++) {
    const t = i / sampleRate;
    const env = 0.2 + 0.14 * Math.sin(t * 1.9) * Math.sin(t * 1.9);
    const wave =
      Math.sin(2 * Math.PI * 220 * t) * 0.55 +
      Math.sin(2 * Math.PI * 440 * t) * 0.3 +
      Math.sin(2 * Math.PI * 880 * t) * 0.15;
    buf[i] = wave * env;
  }
  return buf;
}

function rgbToHex([r, g, b]: [number, number, number]): string {
  const toHex = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace(/^#/, '');
  if (clean.length !== 6) return [0, 177, 64];
  const r = Number.parseInt(clean.slice(0, 2), 16);
  const g = Number.parseInt(clean.slice(2, 4), 16);
  const b = Number.parseInt(clean.slice(4, 6), 16);
  return Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b) ? [r, g, b] : [0, 177, 64];
}

function buildMaskShape(shapeType: MaskShapeType): MaskShape {
  switch (shapeType) {
    case 'rect':
      return { type: 'rect', x: 0.5, y: 0.5, width: 0.72, height: 0.72, cornerRadius: 0.05 };
    case 'polygon':
      return {
        type: 'polygon',
        points: [
          { x: 0.5, y: 0.08 },
          { x: 0.88, y: 0.38 },
          { x: 0.74, y: 0.9 },
          { x: 0.26, y: 0.9 },
          { x: 0.12, y: 0.38 },
        ],
      };
    case 'ellipse':
    default:
      return { type: 'ellipse', cx: 0.5, cy: 0.5, rx: 0.36, ry: 0.4 };
  }
}

function formatTimecode(ms: number, fps = 30): string {
  const safeMs = Math.max(0, Math.floor(ms));
  const totalSeconds = Math.floor(safeMs / 1000);
  const hours = Math.floor(totalSeconds / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  const frames = Math.floor(((safeMs % 1000) / 1000) * fps);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(hours)}:${pad(minutes)}:${pad(seconds)}:${pad(frames)}`;
}

export function CutV2Page() {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const offscreenCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const scopeCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const rendererRef = useRef<VideoFrameRenderer | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lutInputRef = useRef<HTMLInputElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const stripNodesRef = useRef<ChannelStripNodes | null>(null);
  const whisperAdapterRef = useRef<WhisperWorkerAdapter | null>(null);
  const voiceDenoiseEngineRef = useRef<VoiceDenoiseEngine | null>(null);
  const commandStackRef = useRef<CommandStack>(new CommandStack());
  const playheadMsRef = useRef(1200);

  const [rendererBackend, setRendererBackend] = useState<'webgl2' | 'canvas2d'>('canvas2d');
  const [voiceDenoiseStatus, setVoiceDenoiseStatus] = useState<VoiceDenoiseStatus>({
    state: 'idle',
    engine: 'idle',
    progress: 0,
    message: 'Off',
  });
  const [cleanedAudioPcm, setCleanedAudioPcm] = useState<Float32Array | null>(null);
  const [autoCaptionRunning, setAutoCaptionRunning] = useState(false);
  const [autoCaptionProgress, setAutoCaptionProgress] = useState<WhisperProgressEvent | null>(null);
  const [autoCaptionNotice, setAutoCaptionNotice] = useState<string | null>(null);
  const [autoCaptionError, setAutoCaptionError] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('video');
  const [leftPanelsCollapsed, setLeftPanelsCollapsed] = useState(false);
  const [timelineHeight, setTimelineHeight] = useState(300);
  const [monitorZoom, setMonitorZoom] = useState<'fit' | '50' | '75' | '100'>('fit');
  const [playbackQuality, setPlaybackQuality] = useState<PlaybackQuality>('full');
  const [showSafeMargins, setShowSafeMargins] = useState(false);
  const [copiedAttributes, setCopiedAttributes] = useState<CopiedClipAttributes | null>(null);
  const [keyframeEasing, setKeyframeEasing] = useState<EasingType>('easeInOut');
  const defaultStock = SAMPLE_STOCK_MEDIA[0];
  const [projectTitle, setProjectTitle] = useState('Aerial Over Lake Geneva');
  const [videoFrameTick, setVideoFrameTick] = useState(0);
  const [projectSettings] = useState({
    resolution: '1920x1080',
    fps: 30,
    aspectRatio: '16:9',
  });
  const [timelineState, setTimelineState] = useState<TimelineState>(() =>
    createProTimelineState(defaultStock.durationMs)
  );
  const [selectedClip, setSelectedClip] = useState<{ trackId: TrackId; clipId: string } | null>({
    trackId: 'V1',
    clipId: 'v1-main-1',
  });
  const [selectedClips, setSelectedClips] = useState<ClipSelectionRef[]>([
    { trackId: 'V1', clipId: 'v1-main-1' },
  ]);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  // Collapsible Inspector Sections
  const [openSections, setOpenSections] = useState<Record<string, boolean>>({
    composite: true,
    transform: true,
    cropping: false,
    colorGrade: true,
    filmLut: true,
    vignetteBlur: true,
    chromaKey: true,
    alphaMask: true,
  });
  const toggleSection = (key: string) =>
    setOpenSections((prev) => ({ ...prev, [key]: !prev[key] }));

  // Media Pool & playback state (100% real open-source 4K nature/drone MP4s & real .webp posters)
  const [mediaKind, setMediaKind] = useState<'demo' | 'video' | 'image'>('video');
  const [mediaName, setMediaName] = useState(defaultStock.name);
  const [mediaUrl, setMediaUrl] = useState<string | null>(defaultStock.videoUrl ?? null);
  const [posterUrl, setPosterUrl] = useState<string | null>(defaultStock.thumbnailUrl);
  const posterImgRef = useRef<HTMLImageElement | null>(null);
  const [activeMediaId, setActiveMediaId] = useState<string>(defaultStock.id);
  const [mediaPool, setMediaPool] = useState<MediaPoolItem[]>(() =>
    SAMPLE_STOCK_MEDIA.map((s) => ({
      id: s.id,
      name: s.name,
      kind: s.kind,
      bin: s.bin,
      durationMs: s.durationMs,
      url: s.videoUrl ?? null,
      thumbnailUrl: s.thumbnailUrl,
      subtitle: s.subtitle,
      audioKind: s.audioKind,
    }))
  );

  // Preload real photographic .webp poster with CORS so frame 0 renders immediately while MP4 buffers
  useEffect(() => {
    if (!posterUrl) {
      posterImgRef.current = null;
      return;
    }
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      posterImgRef.current = img;
      setVideoFrameTick((t) => t + 1);
    };
    img.onerror = () => {
      posterImgRef.current = null;
    };
    img.src = posterUrl;
  }, [posterUrl]);
  const [durationMs, setDurationMs] = useState(DEMO_DURATION_MS);
  const [playheadMs, setPlayheadMs] = useState(1200);
  const [isPlaying, setIsPlaying] = useState(false);
  const [inPointMs, setInPointMs] = useState(0);
  const [outPointMs, setOutPointMs] = useState(DEMO_DURATION_MS);
  const [loopPlayback, setLoopPlayback] = useState(true);
  const [previewFit, setPreviewFit] = useState<'fit' | 'fill'>('fit');
  const [snapEnabled, setSnapEnabled] = useState(true);
  const [timelineZoom, setTimelineZoom] = useState(1);

  useEffect(() => {
    playheadMsRef.current = playheadMs;
  }, [playheadMs]);

  // Neutral Transform & Composite state (scale: 1.0, rotation: 0° by default — no floating/tilted borders)
  const [baseTransform, setBaseTransform] = useState({
    x: 0,
    y: 0,
    scale: 1,
    rotation: 0,
    opacity: 1,
    blendMode: 'normal' as 'normal' | 'multiply' | 'screen' | 'overlay',
    cropTop: 0,
    cropBottom: 0,
    cropLeft: 0,
    cropRight: 0,
  });
  const [keyframesEnabled, setKeyframesEnabled] = useState(false);
  const [scaleKeyframes, setScaleKeyframes] = useState<Keyframe<number>[]>([
    { timeMs: 0, value: 1.0, easing: 'linear' },
    { timeMs: 10000, value: 1.0, easing: 'linear' },
  ]);
  const [rotationKeyframes] = useState<Keyframe<number>[]>([
    { timeMs: 0, value: 0, easing: 'linear' },
    { timeMs: 10000, value: 0, easing: 'linear' },
  ]);

  // Color grade, LUT, Vignette, & Blur state (neutral full-color defaults)
  const [grade, setGrade] = useState<ColorGrade>({ ...DEFAULT_COLOR_GRADE });
  const [baseVignette, setBaseVignette] = useState(0);
  const [baseBlurPx, setBaseBlurPx] = useState(0);
  const [lutPresetId, setLutPresetId] = useState<string>('none');
  const [customLut, setCustomLut] = useState<ParsedLut | null>(null);
  const [lutError, setLutError] = useState<string | null>(null);
  const [scopes, setScopes] = useState<VideoScopesResult | null>(null);

  // VFX state (chromaKey.ts + masks.ts — disabled by default for full-color unobstructed playback)
  const [chromaKey, setChromaKey] = useState<ChromaKeyParams>({
    ...DEFAULT_CHROMA_KEY,
    enabled: false,
  });
  const [maskEnabled, setMaskEnabled] = useState(false);
  const [maskShapeType, setMaskShapeType] = useState<MaskShapeType>('ellipse');
  const [maskFeather, setMaskFeather] = useState(12);
  const [maskInvert, setMaskInvert] = useState(false);
  const [maskOpacity, setMaskOpacity] = useState(1);

  const maskParams = useMemo<MaskParams>(
    () => ({
      shape: buildMaskShape(maskShapeType),
      feather: maskFeather,
      invert: maskInvert,
      opacity: maskOpacity,
    }),
    [maskShapeType, maskFeather, maskInvert, maskOpacity]
  );

  // Audio strip & PCM analysis state (demo starts with audio; cleared on user import unless file has real audio)
  const [audioStrip, setAudioStrip] = useState<AudioStrip>({ ...DEFAULT_AUDIO_STRIP });
  const [audioPcm, setAudioPcm] = useState<Float32Array>(() => createDemoAudioPcm(10, 48_000));
  const [hasAudio, setHasAudio] = useState<boolean>(true);
  const [markers, setMarkers] = useState<number[]>([]);

  // Dynamic timeline span so extending or duplicating clips smoothly expands the timeline
  const timelineDurationMs = useMemo(() => {
    let maxEnd = durationMs;
    for (const track of timelineState.tracks) {
      for (const clip of track.clips) {
        maxEnd = Math.max(maxEnd, clip.startMs + clip.durationMs);
      }
    }
    return Math.max(durationMs, maxEnd);
  }, [durationMs, timelineState.tracks]);

  // Graphics: Title overlay & Captions (hidden automatically when user loads their own media)
  // CommandStack-backed Title Overlay state (zero cursor jump, zero revert on blur, full Undo/Redo)
  const committedTitle: TitleOverlayState =
    timelineState.titleOverlay ?? DEFAULT_TITLE_OVERLAY_STATE;
  const titleEnabled = committedTitle.enabled;
  const titlePreset = committedTitle.preset;
  const [titleTextDraft, setTitleTextDraft] = useState<string | null>(null);
  const [titleSubtitleDraft, setTitleSubtitleDraft] = useState<string | null>(null);
  const [titleDragDraft, setTitleDragDraft] = useState<{
    x: number;
    y: number;
    scale: number;
    snapX: boolean;
    snapY: boolean;
  } | null>(null);
  const titleInputRef = useRef<HTMLInputElement | null>(null);
  const previewFrameRef = useRef<HTMLDivElement | null>(null);

  const titleText = titleTextDraft ?? committedTitle.text;
  const titleSubtitle = titleSubtitleDraft ?? committedTitle.subtitle;
  const activeTitleX = titleDragDraft?.x ?? committedTitle.x;
  const activeTitleY = titleDragDraft?.y ?? committedTitle.y;
  const activeTitleScale = titleDragDraft?.scale ?? committedTitle.scale;
  const [captionsEnabled, setCaptionsEnabled] = useState(false);
  const [captionsText, setCaptionsText] = useState(DEFAULT_SRT);

  // Non-destructive Effect Layers evaluated at the current playhead
  const evaluatedFx = useMemo(
    () => evaluateActiveEffectLayers(timelineState, playheadMs),
    [timelineState, playheadMs]
  );

  const selectedFxClip = useMemo(() => {
    if (!selectedClip) return null;
    const track = timelineState.tracks.find((t) => t.id === selectedClip.trackId);
    if (!track || track.kind !== 'fx') return null;
    const clip = track.clips.find((c) => c.id === selectedClip.clipId);
    return clip && clip.effect ? { trackId: track.id, clip } : null;
  }, [selectedClip, timelineState.tracks]);

  const resolvedLutId = evaluatedFx.lutPresetId ?? lutPresetId;

  const activeLut = useMemo<ParsedLut | null>(() => {
    if (resolvedLutId === 'custom') return customLut;
    const entry = BUILTIN_LUTS[resolvedLutId];
    if (!entry || !entry.cube) return null;
    return parseCubeLut(entry.cube);
  }, [resolvedLutId, customLut]);

  const effectiveGrade = useMemo<ColorGrade>(
    () => ({
      ...grade,
      exposure: Math.max(-2.5, Math.min(2.5, grade.exposure + evaluatedFx.exposureDelta)),
      temperature: Math.max(-1.5, Math.min(1.5, grade.temperature + evaluatedFx.temperatureDelta)),
      tint: Math.max(-1.5, Math.min(1.5, grade.tint + evaluatedFx.tintDelta)),
      saturation: Math.max(0, Math.min(2.5, grade.saturation * evaluatedFx.saturationMul)),
      lut: activeLut,
      lutIntensity: evaluatedFx.lutPresetId ? evaluatedFx.lutIntensity : grade.lutIntensity,
    }),
    [grade, evaluatedFx, activeLut]
  );

  const effectiveChromaKey = useMemo<ChromaKeyParams>(
    () => ({
      ...chromaKey,
      enabled: chromaKey.enabled || evaluatedFx.chromaKeyEnabled,
    }),
    [chromaKey, evaluatedFx.chromaKeyEnabled]
  );

  const effectiveVignette = Math.min(1, baseVignette + evaluatedFx.vignette);
  const effectiveBlurPx = Math.min(24, baseBlurPx + evaluatedFx.blurPx);

  const transformSpec = useMemo<Transform>(
    () => ({
      x: baseTransform.x,
      y: baseTransform.y,
      scaleX: baseTransform.scale,
      scaleY: baseTransform.scale,
      rotation: baseTransform.rotation,
      opacity: baseTransform.opacity,
      ...(keyframesEnabled
        ? {
            keyframes: {
              scaleX: scaleKeyframes,
              scaleY: scaleKeyframes,
              rotation: rotationKeyframes,
            },
          }
        : {}),
    }),
    [baseTransform, keyframesEnabled, scaleKeyframes, rotationKeyframes]
  );

  const evaluatedTransform = useMemo(
    () => evaluateTransform(transformSpec, playheadMs),
    [transformSpec, playheadMs]
  );

  const titleOverlay = useMemo(
    () =>
      createTitleFromPreset(titlePreset, {
        id: 'title-main',
        text: titleText,
        subtitle: titleSubtitle,
        startMs: 300,
        endMs: Math.min(durationMs, 5500),
      }),
    [titlePreset, titleText, titleSubtitle, durationMs]
  );

  const titleAnim = useMemo(
    () => evaluateTitleAnimation(titleOverlay, playheadMs),
    [titleOverlay, playheadMs]
  );

  const captionCues = useMemo(() => parseCaptions(captionsText), [captionsText]);
  const activeCue = useMemo(() => getActiveCue(captionCues, playheadMs), [captionCues, playheadMs]);

  const videoDenoise = timelineState.videoDenoise ?? DEFAULT_VIDEO_DENOISE;
  const voiceDenoise = timelineState.voiceDenoise ?? DEFAULT_VOICE_DENOISE;
  const activeAudioPcm =
    voiceDenoise.enabled && cleanedAudioPcm && cleanedAudioPcm.length > 0
      ? cleanedAudioPcm
      : audioPcm;

  const waveform = useMemo(
    () => extractWaveformPeaks(activeAudioPcm, { bucketCount: 180 }),
    [activeAudioPcm]
  );

  const loudness = useMemo(() => measureLoudness(activeAudioPcm, 48_000), [activeAudioPcm]);

  // Lazily initialize DeepFilterNet3 (with automatic Web Audio DSP fallback) only when Clean Voice is enabled
  useEffect(() => {
    if (!voiceDenoise.enabled) {
      setCleanedAudioPcm(null);
      return;
    }

    let cancelled = false;
    if (!voiceDenoiseEngineRef.current) {
      voiceDenoiseEngineRef.current = createVoiceDenoiseEngine();
    }
    const engine = voiceDenoiseEngineRef.current;

    void (async () => {
      await engine.ensureLoaded((nextStatus) => {
        if (!cancelled) setVoiceDenoiseStatus(nextStatus);
      });
      if (cancelled || audioPcm.length === 0) return;
      const cleaned = await engine.processPcm(audioPcm, 48_000, voiceDenoise.strength);
      if (!cancelled) {
        setCleanedAudioPcm(cleaned);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [voiceDenoise.enabled, voiceDenoise.strength, audioPcm]);

  // Sync Web Audio channel strip whenever parameters change (created lazily on demand)
  const ensureAudioStripNodes = useCallback(() => {
    if (stripNodesRef.current) return stripNodesRef.current;
    if (typeof window === 'undefined' || typeof window.AudioContext !== 'function') return null;
    const ctx = new window.AudioContext();
    const nodes = createChannelStrip(ctx, {
      ...audioStrip,
      cleanVoiceEnabled: voiceDenoise.enabled,
      cleanVoiceStrength: voiceDenoise.strength,
    });
    nodes.output.connect(ctx.destination);
    audioCtxRef.current = ctx;
    stripNodesRef.current = nodes;
    return nodes;
  }, [audioStrip, voiceDenoise.enabled, voiceDenoise.strength]);

  useEffect(() => {
    if (stripNodesRef.current) {
      updateAudioStrip(stripNodesRef.current, {
        ...audioStrip,
        cleanVoiceEnabled: voiceDenoise.enabled,
        cleanVoiceStrength: voiceDenoise.strength,
      });
    }
  }, [audioStrip, voiceDenoise.enabled, voiceDenoise.strength]);

  useEffect(() => {
    return () => {
      if (stripNodesRef.current) {
        disposeChannelStrip(stripNodesRef.current);
        stripNodesRef.current = null;
      }
      if (audioCtxRef.current) {
        void audioCtxRef.current.close();
        audioCtxRef.current = null;
      }
      if (whisperAdapterRef.current) {
        whisperAdapterRef.current.terminate();
        whisperAdapterRef.current = null;
      }
      if (voiceDenoiseEngineRef.current) {
        voiceDenoiseEngineRef.current.dispose();
        voiceDenoiseEngineRef.current = null;
      }
    };
  }, []);

  // Fullscreen toggle + F / Esc / Space keyboard shortcuts
  const toggleFullscreen = useCallback(async () => {
    const el = rootRef.current;
    if (!el) return;
    try {
      if (!document.fullscreenElement) {
        await el.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      setIsFullscreen((prev) => !prev);
    }
  }, []);

  const syncHistoryFlags = useCallback(() => {
    setCanUndo(commandStackRef.current.canUndo());
    setCanRedo(commandStackRef.current.canRedo());
  }, []);

  useEffect(() => {
    syncHistoryFlags();
  }, [timelineState, syncHistoryFlags]);

  const runTimelineCommand = useCallback(
    (command: TimelineCommand) => {
      setTimelineState((prev) => commandStackRef.current.execute(prev, command));
    },
    []
  );

  // Command stack operations (supports both single clip and multi-select batch operations)
  const handleSelectAll = useCallback(() => {
    const all: ClipSelectionRef[] = [];
    for (const track of timelineState.tracks) {
      for (const clip of track.clips) {
        all.push({ trackId: track.id, clipId: clip.id });
      }
    }
    setSelectedClips(all);
    setSelectedClip(all[0] ?? null);
  }, [timelineState.tracks]);

  const handleDeleteSelectedClip = useCallback(() => {
    if (selectedClips.length > 1) {
      runTimelineCommand(new RemoveMultipleClipsCommand(selectedClips));
      setSelectedClips([]);
      setSelectedClip(null);
      return;
    }
    if (!selectedClip) return;
    const { trackId, clipId } = selectedClip;
    const track = timelineState.tracks.find((t) => t.id === trackId);
    if (track?.kind === 'fx') {
      runTimelineCommand(new RemoveEffectLayerCommand(trackId, clipId));
    } else {
      runTimelineCommand(new RemoveClipCommand(trackId, clipId));
    }
    setSelectedClips([]);
    setSelectedClip(null);
  }, [selectedClip, selectedClips, timelineState.tracks, runTimelineCommand]);

  const handleSplitSelectedClip = useCallback(() => {
    if (!selectedClip) return;
    const { trackId, clipId } = selectedClip;
    const rightClipId = `${clipId}-r-${Date.now().toString(36)}`;
    runTimelineCommand(new SplitClipCommand(trackId, clipId, playheadMs, rightClipId));
  }, [selectedClip, playheadMs, runTimelineCommand]);

  const handleSplitClipAt = useCallback(
    (trackId: TrackId, clipId: string, splitMs: number) => {
      const rightClipId = `${clipId}-r-${Date.now().toString(36)}`;
      runTimelineCommand(new SplitClipCommand(trackId, clipId, splitMs, rightClipId));
    },
    [runTimelineCommand]
  );

  const handleSlipClip = useCallback(
    (trackId: TrackId, clipId: string, nextSourceOffsetMs: number) => {
      runTimelineCommand(new SlipClipCommand(trackId, clipId, nextSourceOffsetMs));
    },
    [runTimelineCommand]
  );

  const handleDuplicateSelectedClip = useCallback(() => {
    const suffix = Date.now().toString(36);
    if (selectedClips.length > 1) {
      const cmd = new DuplicateMultipleClipsCommand(selectedClips, suffix);
      runTimelineCommand(cmd);
      return;
    }
    if (!selectedClip) return;
    const { trackId, clipId } = selectedClip;
    const newId = `${clipId}-dup-${suffix}`;
    runTimelineCommand(new DuplicateClipCommand(trackId, clipId, newId));
    setSelectedClip({ trackId, clipId: newId });
    setSelectedClips([{ trackId, clipId: newId }]);
  }, [selectedClip, selectedClips, runTimelineCommand]);

  const handleMoveMultipleClips = useCallback(
    (deltaMs: number) => {
      if (selectedClips.length < 2) return;
      runTimelineCommand(new MoveMultipleClipsCommand(selectedClips, deltaMs));
    },
    [selectedClips, runTimelineCommand]
  );

  const [activeTool, setActiveTool] = useState<TimelineToolMode>('select');

  const handleAddTrack = useCallback(
    (kind: TrackKind) => {
      runTimelineCommand(new AddTrackCommand(kind));
    },
    [runTimelineCommand]
  );

  const handleRemoveTrack = useCallback(
    (trackId: TrackId, force = false) => {
      runTimelineCommand(new RemoveTrackCommand(trackId, force));
    },
    [runTimelineCommand]
  );

  const handleUpdateTrackSettings = useCallback(
    (trackId: TrackId, patch: TrackSettingsPatch) => {
      runTimelineCommand(new UpdateTrackSettingsCommand(trackId, patch));
    },
    [runTimelineCommand]
  );

  const handleSetClipSpeed = useCallback(
    (trackId: TrackId, clipId: string, speed: number, reversed: boolean) => {
      runTimelineCommand(new SetClipSpeedCommand(trackId, clipId, speed, reversed));
    },
    [runTimelineCommand]
  );

  const handleFreezeFrameSelected = useCallback(() => {
    const targetRef =
      selectedClip ??
      (() => {
        const v1 = timelineState.tracks.find((t) => t.id === 'V1');
        return v1 && v1.clips[0] ? { trackId: v1.id, clipId: v1.clips[0].id } : null;
      })();
    if (!targetRef) return;
    const freezeId = `freeze-${Date.now().toString(36)}`;
    runTimelineCommand(
      new FreezeFrameCommand(targetRef.trackId, targetRef.clipId, playheadMs, freezeId, 2000)
    );
    setSelectedClip({ trackId: targetRef.trackId, clipId: freezeId });
    setSelectedClips([{ trackId: targetRef.trackId, clipId: freezeId }]);
  }, [selectedClip, timelineState.tracks, playheadMs, runTimelineCommand]);

  const handleRippleDeleteSelected = useCallback(() => {
    if (!selectedClip) return;
    runTimelineCommand(new RippleDeleteClipCommand(selectedClip.trackId, selectedClip.clipId));
    setSelectedClip(null);
    setSelectedClips([]);
  }, [selectedClip, runTimelineCommand]);

  const handleAutoBeatSplit = useCallback(() => {
    // Split selected video/audio clip at nearest musical beat (every 2000ms) or current playhead
    const targetRef =
      selectedClip ??
      (() => {
        const v1 = timelineState.tracks.find((t) => t.id === 'V1');
        return v1 && v1.clips[0] ? { trackId: v1.id, clipId: v1.clips[0].id } : null;
      })();
    if (!targetRef) return;
    const track = timelineState.tracks.find((t) => t.id === targetRef.trackId);
    const clip = track?.clips.find((c) => c.id === targetRef.clipId);
    if (!track || !clip) return;
    const beatIntervalMs = 2000;
    const beatMs =
      Math.round(playheadMs / beatIntervalMs) * beatIntervalMs ||
      Math.round(clip.startMs + clip.durationMs / 2);
    const splitAt =
      beatMs > clip.startMs + 200 && beatMs < clip.startMs + clip.durationMs - 200
        ? beatMs
        : Math.round(clip.startMs + clip.durationMs / 2);
    const rightId = `${clip.id}-beat-${Date.now().toString(36)}`;
    runTimelineCommand(new SplitClipCommand(track.id, clip.id, splitAt, rightId));
    setMarkers((prev) => (prev.includes(splitAt) ? prev : [...prev, splitAt].sort((a, b) => a - b)));
  }, [selectedClip, timelineState.tracks, playheadMs, runTimelineCommand]);

  const handleCommitTitleOverlay = useCallback(
    (patch: Partial<TitleOverlayState>, label = 'Update Title Overlay') => {
      runTimelineCommand(new UpdateTitleOverlayCommand(patch, label));
    },
    [runTimelineCommand]
  );

  const handleCopyClipAttributes = useCallback(
    (trackId: TrackId, clipId: string) => {
      const track = timelineState.tracks.find((t) => t.id === trackId);
      const clip = track?.clips.find((c) => c.id === clipId);
      if (!clip) return;
      setCopiedAttributes({
        speed: clip.speed ?? 1,
        reversed: Boolean(clip.reversed),
        fadeInMs: clip.fadeInMs ?? 0,
        fadeOutMs: clip.fadeOutMs ?? 0,
        gainDb: clip.gainDb ?? 0,
        colorGrade: {
          exposure: grade.exposure,
          temperature: grade.temperature,
          tint: grade.tint,
          saturation: grade.saturation,
          lutPresetId,
        },
        transform: {
          x: baseTransform.x,
          y: baseTransform.y,
          scaleX: baseTransform.scale,
          scaleY: baseTransform.scale,
          rotation: baseTransform.rotation,
          opacity: baseTransform.opacity,
        },
      });
    },
    [timelineState.tracks, grade, lutPresetId, baseTransform]
  );

  const handlePasteClipAttributes = useCallback(() => {
    if (!copiedAttributes) return;
    const targets =
      selectedClips.length > 0
        ? selectedClips
        : selectedClip
          ? [selectedClip]
          : [];
    if (targets.length === 0) return;
    runTimelineCommand(new PasteClipAttributesCommand(targets, copiedAttributes));
    if (copiedAttributes.colorGrade) {
      setGrade((g) => ({
        ...g,
        exposure: copiedAttributes.colorGrade!.exposure,
        temperature: copiedAttributes.colorGrade!.temperature,
        tint: copiedAttributes.colorGrade!.tint,
        saturation: copiedAttributes.colorGrade!.saturation,
      }));
      if (copiedAttributes.colorGrade.lutPresetId) {
        setLutPresetId(copiedAttributes.colorGrade.lutPresetId);
      }
    }
  }, [copiedAttributes, selectedClips, selectedClip, runTimelineCommand]);

  const handleNestSelectedClips = useCallback(() => {
    if (selectedClips.length < 2) return;
    const compoundId = `nest-${Date.now().toString(36)}`;
    const cmd = new NestClipsCommand(selectedClips, compoundId, 'Nested Sequence');
    runTimelineCommand(cmd);
    if (cmd.createdRef) {
      setSelectedClip(cmd.createdRef);
      setSelectedClips([cmd.createdRef]);
    }
  }, [selectedClips, runTimelineCommand]);

  const handleSetClipAudioFade = useCallback(
    (
      trackId: TrackId,
      clipId: string,
      patch: { fadeInMs?: number; fadeOutMs?: number; gainDb?: number }
    ) => {
      runTimelineCommand(new SetClipAudioFadeCommand(trackId, clipId, patch));
    },
    [runTimelineCommand]
  );

  const handleRollTrim = useCallback(
    (trackId: TrackId, leftClipId: string, rightClipId: string, nextCutMs: number) => {
      runTimelineCommand(new RollTrimCommand(trackId, leftClipId, rightClipId, nextCutMs));
    },
    [runTimelineCommand]
  );

  const handleDropItem = useCallback(
    (drag: CutDragPayload, targetTrackId: TrackId, dropTimeMs: number) => {
      const startMs = Math.max(0, Math.round(dropTimeMs));
      const p = drag.payload;

      if (drag.kind === 'media-video' || drag.kind === 'media-image') {
        const hovered = timelineState.tracks.find((t) => t.id === targetTrackId);
        let videoTrackId: TrackId =
          hovered && hovered.kind === 'video' && !hovered.locked
            ? hovered.id
            : (timelineState.tracks.find((t) => t.kind === 'video' && !t.locked)?.id ?? 'V1');

        if (!timelineState.tracks.some((t) => t.id === videoTrackId)) {
          runTimelineCommand(new AddTrackCommand('video'));
          videoTrackId = 'V1';
        }
        const clipId = `drop-v-${Date.now().toString(36)}`;
        const durMs = typeof p.durationMs === 'number' && p.durationMs > 200 ? p.durationMs : 6000;
        const name = typeof p.name === 'string' ? p.name : drag.id;
        const thumb = typeof p.thumbnailUrl === 'string' ? p.thumbnailUrl : undefined;
        const url = typeof p.url === 'string' ? p.url : null;
        const groupId = drag.kind === 'media-video' ? `av-drop-${Date.now().toString(36)}` : undefined;

        runTimelineCommand(
          new AddClipCommand(videoTrackId, {
            id: clipId,
            trackId: videoTrackId,
            name,
            startMs,
            durationMs: durMs,
            sourceDurationMs: durMs,
            linkedGroupId: groupId,
            thumbnails: thumb ? [thumb, thumb, thumb, thumb] : undefined,
          })
        );
        if (groupId) {
          const audioTrack =
            timelineState.tracks.find((t) => t.kind === 'audio' && !t.locked) ??
            timelineState.tracks.find((t) => t.id === 'A1');
          if (audioTrack) {
            runTimelineCommand(
              new AddClipCommand(audioTrack.id, {
                id: `drop-a-${Date.now().toString(36)}`,
                trackId: audioTrack.id,
                name: `${name} (Audio)`,
                startMs,
                durationMs: durMs,
                sourceDurationMs: durMs,
                linkedGroupId: groupId,
              })
            );
          }
        }
        if (url) {
          setMediaKind(drag.kind === 'media-image' ? 'image' : 'video');
          setMediaUrl(url);
          if (thumb) setPosterUrl(thumb);
          setMediaName(name);
          setHasAudio(true);
          setVideoFrameTick((t) => t + 1);
        }
        setSelectedClip({ trackId: videoTrackId, clipId });
        setSelectedClips([{ trackId: videoTrackId, clipId }]);
        return;
      }

      if (drag.kind === 'media-audio') {
        const hovered = timelineState.tracks.find((t) => t.id === targetTrackId);
        const audioTrackId: TrackId =
          hovered && hovered.kind === 'audio' && !hovered.locked
            ? hovered.id
            : (timelineState.tracks.find((t) => t.kind === 'audio' && !t.locked)?.id ?? 'A1');
        const clipId = `drop-a-${Date.now().toString(36)}`;
        const durMs = typeof p.durationMs === 'number' && p.durationMs > 200 ? p.durationMs : 8000;
        const name = typeof p.name === 'string' ? p.name : drag.id;
        runTimelineCommand(
          new AddClipCommand(audioTrackId, {
            id: clipId,
            trackId: audioTrackId,
            name,
            startMs,
            durationMs: durMs,
            sourceDurationMs: durMs,
            looped: true,
          })
        );
        setHasAudio(true);
        setSelectedClip({ trackId: audioTrackId, clipId });
        setSelectedClips([{ trackId: audioTrackId, clipId }]);
        return;
      }

      if (drag.kind === 'lut' || drag.kind === 'effect') {
        const hovered = timelineState.tracks.find((t) => t.id === targetTrackId);
        const fxTrackId: TrackId =
          hovered && hovered.kind === 'fx' && !hovered.locked ? hovered.id : 'FX1';
        const preset: EffectLayerPreset =
          drag.kind === 'lut'
            ? 'lut'
            : ((typeof p.preset === 'string' ? p.preset : 'colorGrade') as EffectLayerPreset);
        const label = typeof p.label === 'string' ? p.label : drag.id;
        const lutId = typeof p.lutId === 'string' ? p.lutId : undefined;
        const effect = createDefaultEffectConfig(preset);
        if (lutId) {
          effect.lutPresetId = lutId;
          effect.lutIntensity = 1;
          setLutPresetId(lutId);
        }
        // Ensure dropped FX layer immediately covers the current playhead for instant monitor feedback
        const effectiveStart =
          playheadMs >= startMs && playheadMs <= startMs + 4000
            ? startMs
            : Math.max(0, Math.min(startMs, Math.round(playheadMs)));
        const effectiveDur = Math.max(4000, Math.round(playheadMs) - effectiveStart + 2000);
        const fxClipId = `fx-drop-${Date.now().toString(36)}`;
        runTimelineCommand(
          new AddEffectLayerCommand(
            {
              id: fxClipId,
              trackId: fxTrackId,
              name: label,
              startMs: effectiveStart,
              durationMs: effectiveDur,
              effect,
            },
            fxTrackId
          )
        );
        setSelectedClip({ trackId: fxTrackId, clipId: fxClipId });
        setSelectedClips([{ trackId: fxTrackId, clipId: fxClipId }]);
        setVideoFrameTick((t) => t + 1);
        return;
      }

      if (drag.kind === 'video-transition' || drag.kind === 'audio-transition') {
        const wantKind: TrackKind = drag.kind === 'audio-transition' ? 'audio' : 'video';
        const hovered = timelineState.tracks.find((t) => t.id === targetTrackId);
        const track =
          hovered && hovered.kind === wantKind && hovered.clips.length > 0
            ? hovered
            : timelineState.tracks.find((t) => t.kind === wantKind && t.clips.length > 0);
        if (!track || track.clips.length === 0) return;

        let bestClip = track.clips[0];
        let bestEdge: 'in' | 'out' = 'in';
        let bestDist = Infinity;
        for (const c of track.clips) {
          const distIn = Math.abs(c.startMs - startMs);
          const distOut = Math.abs(c.startMs + c.durationMs - startMs);
          if (distIn < bestDist) {
            bestDist = distIn;
            bestClip = c;
            bestEdge = 'in';
          }
          if (distOut < bestDist) {
            bestDist = distOut;
            bestClip = c;
            bestEdge = 'out';
          }
        }
        const label = typeof p.label === 'string' ? p.label : drag.id;
        runTimelineCommand(
          new ApplyClipTransitionCommand(track.id, bestClip.id, bestEdge, {
            id: drag.id,
            label,
            durationMs: 1000,
          })
        );
        setSelectedClip({ trackId: track.id, clipId: bestClip.id });
        setSelectedClips([{ trackId: track.id, clipId: bestClip.id }]);
        setVideoFrameTick((t) => t + 1);
        return;
      }

      if (drag.kind === 'title') {
        const hovered = timelineState.tracks.find((t) => t.id === targetTrackId);
        const vTrackId: TrackId =
          hovered && hovered.kind === 'video' && !hovered.locked
            ? hovered.id
            : (timelineState.tracks.find((t) => t.id === 'V2' && !t.locked)?.id ?? 'V1');
        const label = typeof p.label === 'string' ? p.label : 'Title';
        const nextPreset =
          typeof p.titlePreset === 'string' ? (p.titlePreset as TitlePresetId) : 'lowerThird';
        const clipId = `title-drop-${Date.now().toString(36)}`;
        runTimelineCommand(
          new AddClipCommand(vTrackId, {
            id: clipId,
            trackId: vTrackId,
            name: `Title: ${label}`,
            startMs,
            durationMs: 4000,
            titlePresetId: nextPreset,
          })
        );
        setTitleTextDraft(null);
        runTimelineCommand(
          new UpdateTitleOverlayCommand(
            { enabled: true, preset: nextPreset, text: label },
            `Drop Title ${label}`
          )
        );
        setSelectedClip({ trackId: vTrackId, clipId });
        setSelectedClips([{ trackId: vTrackId, clipId }]);
      }
    },
    [timelineState.tracks, playheadMs, runTimelineCommand]
  );

  const handleDropExternalFiles = useCallback(
    (files: FileList) => {
      const first = files[0];
      if (first) {
        handleLoadMedia(first);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    []
  );

  const handleToggleLinkSelected = useCallback(() => {
    if (!selectedClip) {
      // Fallback: if V1 and A1 both have a first clip, toggle their link
      const v1 = timelineState.tracks.find((t) => t.id === 'V1')?.clips[0];
      const a1 = timelineState.tracks.find((t) => t.id === 'A1')?.clips[0];
      if (!v1 || !a1) return;
      if (v1.linkedGroupId) {
        runTimelineCommand(new UnlinkClipsCommand(v1.linkedGroupId));
      } else {
        runTimelineCommand(
          new LinkClipsCommand(
            [
              { trackId: 'V1', clipId: v1.id },
              { trackId: 'A1', clipId: a1.id },
            ],
            `av-${Date.now().toString(36)}`
          )
        );
      }
      return;
    }

    const track = timelineState.tracks.find((t) => t.id === selectedClip.trackId);
    const clip = track?.clips.find((c) => c.id === selectedClip.clipId);
    if (!track || !clip) return;

    if (clip.linkedGroupId) {
      runTimelineCommand(new UnlinkClipsCommand(clip.linkedGroupId));
      return;
    }

    // Link selected video clip with matching/first audio clip (or vice versa)
    const partnerKind = track.kind === 'video' ? 'audio' : track.kind === 'audio' ? 'video' : null;
    if (!partnerKind) return;
    const partnerTrack = timelineState.tracks.find(
      (t) => t.kind === partnerKind && t.clips.length > 0
    );
    const partnerClip =
      partnerTrack?.clips.find((c) => Math.abs(c.startMs - clip.startMs) < 300) ??
      partnerTrack?.clips[0];
    if (!partnerTrack || !partnerClip) return;

    runTimelineCommand(
      new LinkClipsCommand(
        [
          { trackId: track.id, clipId: clip.id },
          { trackId: partnerTrack.id, clipId: partnerClip.id },
        ],
        `av-${Date.now().toString(36)}`
      )
    );
  }, [selectedClip, timelineState.tracks, runTimelineCommand]);

  const handleAddMarker = useCallback(() => {
    const t = Math.round(playheadMsRef.current);
    setMarkers((prev) => {
      if (prev.some((m) => Math.abs(m - t) < 120)) return prev;
      return [...prev, t].sort((a, b) => a - b);
    });
  }, []);

  const handleMoveClip = useCallback(
    (sourceTrackId: TrackId, clipId: string, nextStartMs: number, targetTrackId?: TrackId) => {
      runTimelineCommand(new MoveClipCommand(sourceTrackId, clipId, nextStartMs, targetTrackId));
    },
    [runTimelineCommand]
  );

  const handleTrimClip = useCallback(
    (
      trackId: TrackId,
      clipId: string,
      nextStartMs: number,
      nextDurationMs: number,
      nextSourceOffsetMs?: number
    ) => {
      runTimelineCommand(
        new TrimClipCommand(trackId, clipId, nextStartMs, nextDurationMs, nextSourceOffsetMs)
      );
    },
    [runTimelineCommand]
  );

  const handleReorderTrack = useCallback(
    (trackId: TrackId, direction: 'up' | 'down') => {
      runTimelineCommand(new ReorderTrackCommand(trackId, direction));
    },
    [runTimelineCommand]
  );

  const handleToggleTrackLock = useCallback((trackId: TrackId) => {
    setTimelineState((prev) => ({
      ...prev,
      tracks: prev.tracks.map((t) => (t.id === trackId ? { ...t, locked: !t.locked } : t)),
    }));
  }, []);

  const handleAddEffectLayer = useCallback(
    (preset: EffectLayerPreset = 'colorGrade', customName?: string) => {
      const fxId = `fx-${Date.now().toString(36)}`;
      const start = Math.max(0, Math.min(durationMs - 1000, Math.round(playheadMsRef.current)));
      const dur = Math.min(
        Math.max(2500, Math.round(durationMs * 0.45)),
        Math.max(1000, durationMs - start)
      );
      const clip = {
        id: fxId,
        trackId: 'V3' as const,
        name: customName ?? EFFECT_LAYER_PRESET_LABELS[preset],
        startMs: start,
        durationMs: dur,
        effect: createDefaultEffectConfig(preset),
      };
      runTimelineCommand(new AddEffectLayerCommand(clip, 'V3'));
      setSelectedClip({ trackId: 'V3', clipId: fxId });
      setSelectedClips([{ trackId: 'V3', clipId: fxId }]);
      setInspectorTab('vfx');
    },
    [durationMs, runTimelineCommand]
  );

  const handleDeleteEffectLayer = useCallback(
    (trackId: TrackId, clipId: string) => {
      runTimelineCommand(new RemoveEffectLayerCommand(trackId, clipId));
      setSelectedClip((prev) =>
        prev && prev.trackId === trackId && prev.clipId === clipId ? null : prev
      );
      setSelectedClips((prev) =>
        prev.filter((r) => !(r.trackId === trackId && r.clipId === clipId))
      );
    },
    [runTimelineCommand]
  );

  const handleUpdateEffectLayer = useCallback(
    (trackId: TrackId, clipId: string, patch: Partial<EffectLayerConfig>) => {
      runTimelineCommand(new UpdateEffectLayerCommand(trackId, clipId, patch));
    },
    [runTimelineCommand]
  );

  const handleSelectClip = useCallback((selection: { trackId: TrackId; clipId: string } | null) => {
    setSelectedClip(selection);
    if (!selection) return;
    if (selection.trackId.startsWith('FX') || selection.trackId === 'V3' || selection.trackId === 'V2') {
      setInspectorTab('vfx');
    } else if (selection.trackId.startsWith('V')) {
      setInspectorTab('video');
    } else if (selection.trackId.startsWith('A')) {
      setInspectorTab('audio');
    }
  }, []);

  const handleUndo = useCallback(() => {
    if (!commandStackRef.current.canUndo()) return;
    setTimelineState((prev) => commandStackRef.current.undo(prev));
    setSelectedClip(null);
    setSelectedClips([]);
    syncHistoryFlags();
  }, [syncHistoryFlags]);

  const handleRedo = useCallback(() => {
    if (!commandStackRef.current.canRedo()) return;
    setTimelineState((prev) => commandStackRef.current.redo(prev));
    setSelectedClip(null);
    setSelectedClips([]);
    syncHistoryFlags();
  }, [syncHistoryFlags]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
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
      if ((e.metaKey || e.ctrlKey) && key === 'a') {
        e.preventDefault();
        handleSelectAll();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && key === 'b') {
        e.preventDefault();
        handleSplitSelectedClip();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && key === 'd') {
        e.preventDefault();
        handleDuplicateSelectedClip();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) {
          handleRedo();
        } else {
          handleUndo();
        }
        return;
      }
      if ((e.metaKey || e.ctrlKey) && key === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }

      if (e.metaKey || e.ctrlKey || e.altKey) return;

      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedClip || selectedClips.length > 0) {
          e.preventDefault();
          if (e.shiftKey && selectedClip) {
            handleRippleDeleteSelected();
          } else {
            handleDeleteSelectedClip();
          }
        }
      } else if (key === 'a' || key === 'v') {
        e.preventDefault();
        setActiveTool('select');
      } else if (key === 't') {
        e.preventDefault();
        setActiveTool('trim');
      } else if (key === 'b') {
        e.preventDefault();
        setActiveTool('blade');
      } else if (key === 'y') {
        e.preventDefault();
        setActiveTool('slip');
      } else if (key === 's') {
        e.preventDefault();
        setSnapEnabled((s) => !s);
      } else if (key === 'm') {
        e.preventDefault();
        handleAddMarker();
      } else if (key === 'f') {
        e.preventDefault();
        void toggleFullscreen();
      } else if (e.key === 'Escape' && isFullscreen) {
        setIsFullscreen(false);
      } else if (e.key === ' ') {
        e.preventDefault();
        setIsPlaying((p) => !p);
      }
    };
    document.addEventListener('fullscreenchange', onFsChange);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('fullscreenchange', onFsChange);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [
    toggleFullscreen,
    isFullscreen,
    selectedClip,
    selectedClips.length,
    handleDeleteSelectedClip,
    handleRippleDeleteSelected,
    handleSplitSelectedClip,
    handleDuplicateSelectedClip,
    handleAddMarker,
    handleSelectAll,
    handleUndo,
    handleRedo,
  ]);

  // Playback loop
  useEffect(() => {
    if (!isPlaying) {
      if (videoRef.current && !videoRef.current.paused) {
        videoRef.current.pause();
      }
      return;
    }

    if (mediaKind === 'video' && videoRef.current) {
      videoRef.current.currentTime = playheadMsRef.current / 1000;
      void videoRef.current.play().catch(() => {});
    }

    let rafId = 0;
    let lastTs = performance.now();
    const tick = (now: number) => {
      const dt = now - lastTs;
      lastTs = now;
      setPlayheadMs((prev) => {
        const next = prev + dt;
        if (next >= durationMs) {
          if (loopPlayback) {
            return 0;
          }
          setIsPlaying(false);
          return durationMs;
        }
        return next;
      });
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, durationMs, mediaKind, loopPlayback]);

  // Initialize WebGL2 renderer (with automatic Canvas2D fallback) and dispose cleanly on unmount
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const renderer = createWebGLRenderer(canvas);
    renderer.resize(PREVIEW_W, PREVIEW_H);
    rendererRef.current = renderer;
    setRendererBackend(renderer.backend);
    return () => {
      renderer.dispose();
      rendererRef.current = null;
    };
  }, []);

  // Upload parsed .cube LUT to TEXTURE_3D whenever the active LUT changes
  useEffect(() => {
    rendererRef.current?.setLut(activeLut);
  }, [activeLut, rendererBackend]);

  // Render active frame through single-pass WebGL2 (or Canvas2D fallback) + live scopes
  useEffect(() => {
    const previewCanvas = canvasRef.current;
    const renderer = rendererRef.current;
    if (!previewCanvas || !renderer) return;

    // Stage active clip + transform onto a reusable 2D canvas at full preview resolution
    let srcCanvas = offscreenCanvasRef.current;
    if (!srcCanvas || srcCanvas.width !== PREVIEW_W || srcCanvas.height !== PREVIEW_H) {
      srcCanvas = document.createElement('canvas');
      srcCanvas.width = PREVIEW_W;
      srcCanvas.height = PREVIEW_H;
      offscreenCanvasRef.current = srcCanvas;
    }
    const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
    if (!srcCtx) return;

    srcCtx.save();
    srcCtx.clearRect(0, 0, PREVIEW_W, PREVIEW_H);
    srcCtx.fillStyle = '#000000';
    srcCtx.fillRect(0, 0, PREVIEW_W, PREVIEW_H);

    // Optional Cropping clip rect
    if (
      baseTransform.cropTop > 0 ||
      baseTransform.cropBottom > 0 ||
      baseTransform.cropLeft > 0 ||
      baseTransform.cropRight > 0
    ) {
      const cx0 = (baseTransform.cropLeft / 100) * PREVIEW_W;
      const cy0 = (baseTransform.cropTop / 100) * PREVIEW_H;
      const cw = Math.max(1, PREVIEW_W - cx0 - (baseTransform.cropRight / 100) * PREVIEW_W);
      const ch = Math.max(1, PREVIEW_H - cy0 - (baseTransform.cropBottom / 100) * PREVIEW_H);
      srcCtx.beginPath();
      srcCtx.rect(cx0, cy0, cw, ch);
      srcCtx.clip();
    }

    srcCtx.filter = effectiveBlurPx > 0 ? `blur(${effectiveBlurPx}px)` : 'none';
    srcCtx.translate(PREVIEW_W / 2 + evaluatedTransform.x, PREVIEW_H / 2 + evaluatedTransform.y);
    if (evaluatedTransform.rotation !== 0) {
      srcCtx.rotate((evaluatedTransform.rotation * Math.PI) / 180);
    }
    if (evaluatedTransform.scaleX !== 1 || evaluatedTransform.scaleY !== 1) {
      srcCtx.scale(evaluatedTransform.scaleX, evaluatedTransform.scaleY);
    }
    srcCtx.globalAlpha = evaluatedTransform.opacity;
    srcCtx.translate(-PREVIEW_W / 2, -PREVIEW_H / 2);

    const drawSourceFitted = (el: HTMLVideoElement | HTMLImageElement, natW: number, natH: number) => {
      if (natW <= 0 || natH <= 0) {
        srcCtx.drawImage(el, 0, 0, PREVIEW_W, PREVIEW_H);
        return;
      }
      const scaleFit =
        previewFit === 'fit'
          ? Math.min(PREVIEW_W / natW, PREVIEW_H / natH)
          : Math.max(PREVIEW_W / natW, PREVIEW_H / natH);
      const dw = natW * scaleFit;
      const dh = natH * scaleFit;
      const dx = (PREVIEW_W - dw) * 0.5;
      const dy = (PREVIEW_H - dh) * 0.5;
      srcCtx.drawImage(el, dx, dy, dw, dh);
    };

    const qualityScale =
      playbackQuality === 'quarter' ? 0.25 : playbackQuality === 'half' ? 0.5 : 1;
    const renderW = Math.max(160, Math.round(PREVIEW_W * qualityScale));
    const renderH = Math.max(90, Math.round(PREVIEW_H * qualityScale));
    if (previewCanvas.width !== renderW || previewCanvas.height !== renderH) {
      previewCanvas.width = renderW;
      previewCanvas.height = renderH;
    }

    if (mediaKind === 'video' && videoRef.current && videoRef.current.readyState >= 2) {
      drawSourceFitted(
        videoRef.current,
        videoRef.current.videoWidth || PREVIEW_W,
        videoRef.current.videoHeight || PREVIEW_H
      );
    } else if (mediaKind === 'image' && imageRef.current && imageRef.current.complete) {
      drawSourceFitted(
        imageRef.current,
        imageRef.current.naturalWidth || PREVIEW_W,
        imageRef.current.naturalHeight || PREVIEW_H
      );
    } else if (
      posterImgRef.current &&
      posterImgRef.current.complete &&
      posterImgRef.current.naturalWidth > 0
    ) {
      drawSourceFitted(
        posterImgRef.current,
        posterImgRef.current.naturalWidth,
        posterImgRef.current.naturalHeight
      );
    } else {
      srcCtx.fillStyle = '#09090b';
      srcCtx.fillRect(0, 0, PREVIEW_W, PREVIEW_H);
    }
    srcCtx.restore();

    // Non-destructive Vignette pass (works identically on WebGL2 and Canvas2D fallback)
    if (effectiveVignette > 0) {
      srcCtx.save();
      const cx = PREVIEW_W * 0.5;
      const cy = PREVIEW_H * 0.5;
      const rInner = Math.min(PREVIEW_W, PREVIEW_H) * 0.28;
      const rOuter = Math.hypot(cx, cy);
      const vig = srcCtx.createRadialGradient(cx, cy, rInner, cx, cy, rOuter);
      vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
      vig.addColorStop(1, `rgba(0, 0, 0, ${(effectiveVignette * 0.82).toFixed(3)})`);
      srcCtx.fillStyle = vig;
      srcCtx.fillRect(0, 0, PREVIEW_W, PREVIEW_H);
      srcCtx.restore();
    }

    // Polygon masks fall back to CPU SDF masking since the WebGL2 shader handles rect/ellipse
    const isPolygonMask = maskEnabled && maskShapeType === 'polygon';
    if (isPolygonMask) {
      const stagedFrame = srcCtx.getImageData(0, 0, PREVIEW_W, PREVIEW_H);
      applyMask(stagedFrame, maskParams, { inPlace: true });
      srcCtx.putImageData(stagedFrame, 0, 0);
    }

    // Single-pass GPU render: Bilateral/Chroma Denoise -> Chroma Key -> SDF Mask -> Exposure -> WB/Tint -> LGG -> Saturation -> 3D LUT
    renderer.render(srcCanvas, {
      grade: effectiveGrade,
      chromaKey: effectiveChromaKey,
      mask: maskEnabled && !isPolygonMask ? maskParams : null,
      videoDenoise,
    });

    // Downsample rendered output for live scopes without full-res readback
    let scopeCanvas = scopeCanvasRef.current;
    if (!scopeCanvas) {
      scopeCanvas = document.createElement('canvas');
      scopeCanvas.width = 160;
      scopeCanvas.height = 90;
      scopeCanvasRef.current = scopeCanvas;
    }
    const scopeCtx = scopeCanvas.getContext('2d', { willReadFrequently: true });
    if (scopeCtx) {
      scopeCtx.clearRect(0, 0, 160, 90);
      scopeCtx.drawImage(previewCanvas, 0, 0, 160, 90);
      const scopeFrame = scopeCtx.getImageData(0, 0, 160, 90);
      setScopes(
        computeVideoScopes(scopeFrame, {
          waveformWidth: 96,
          waveformBins: 48,
          vectorscopeSize: 64,
          maxSamplePixels: 14_400,
        })
      );
    }
  }, [
    playheadMs,
    mediaKind,
    playbackQuality,
    videoFrameTick,
    previewFit,
    baseTransform,
    evaluatedTransform,
    effectiveVignette,
    effectiveBlurPx,
    effectiveGrade,
    effectiveChromaKey,
    videoDenoise,
    maskEnabled,
    maskShapeType,
    maskParams,
    rendererBackend,
  ]);

  // Helper to capture crisp RGB thumbnail data URL from loaded video or image
  const captureSourceThumbnail = useCallback((el: HTMLVideoElement | HTMLImageElement): string | null => {
    try {
      const thumbCanvas = document.createElement('canvas');
      thumbCanvas.width = 160;
      thumbCanvas.height = 90;
      const ctx = thumbCanvas.getContext('2d');
      if (!ctx) return null;
      ctx.drawImage(el, 0, 0, 160, 90);
      return thumbCanvas.toDataURL('image/jpeg', 0.72);
    } catch {
      return null;
    }
  }, []);

  // Upsert the active imported media clip onto V1 Main Video (and optionally clear demo audio / attach real linked A1)
  const syncImportedClipToV1 = useCallback(
    (
      clipName: string,
      clipDurationMs: number,
      thumbnailUrl?: string,
      opts?: { clearDemoAudio?: boolean; linkedAudio?: boolean }
    ) => {
      const safeDur = Math.max(1000, Math.round(clipDurationMs));
      const filmstrip = thumbnailUrl ? Array.from({ length: 8 }, () => thumbnailUrl) : undefined;
      setTimelineState((prev) => ({
        ...prev,
        tracks: prev.tracks.map((track) => {
          if (track.id === 'V1') {
            const existingMain = track.clips.find((c) => c.id === 'v1-main-1');
            const otherClips = track.clips.filter((c) => c.id !== 'v1-main-1');
            const nextLinkedGroup =
              opts?.linkedAudio === true
                ? 'av-main-1'
                : opts?.clearDemoAudio
                  ? undefined
                  : existingMain?.linkedGroupId;
            return {
              ...track,
              clips: [
                {
                  id: 'v1-main-1',
                  trackId: 'V1',
                  name: clipName,
                  startMs: existingMain?.startMs ?? 0,
                  durationMs: safeDur,
                  sourceDurationMs: safeDur,
                  ...(nextLinkedGroup ? { linkedGroupId: nextLinkedGroup } : {}),
                  ...(filmstrip
                    ? { thumbnails: filmstrip }
                    : existingMain?.thumbnails
                      ? { thumbnails: existingMain.thumbnails }
                      : {}),
                },
                ...otherClips,
              ],
            };
          }
          if (track.id === 'A1') {
            if (opts?.linkedAudio) {
              return {
                ...track,
                clips: [
                  {
                    id: 'a1-main-1',
                    trackId: 'A1',
                    name: `${clipName} (Audio)`,
                    startMs: 0,
                    durationMs: safeDur,
                    sourceDurationMs: safeDur,
                    linkedGroupId: 'av-main-1',
                  },
                ],
              };
            }
            if (opts?.clearDemoAudio) {
              return { ...track, clips: [] };
            }
            // Keep existing real user A1 clip duration synced when video metadata resolves
            return {
              ...track,
              clips: track.clips.map((c) =>
                c.id === 'a1-main-1'
                  ? { ...c, durationMs: safeDur, sourceDurationMs: safeDur }
                  : {
                      ...c,
                      startMs: Math.min(c.startMs, Math.max(0, safeDur - 400)),
                      durationMs: Math.min(c.durationMs, safeDur),
                    }
              ),
            };
          }
          if (track.id === 'A2' || track.id === 'A3') {
            if (opts?.clearDemoAudio) {
              // Remove fake demo green audio bars on user import
              return { ...track, clips: [] };
            }
            return {
              ...track,
              clips: track.clips.map((c) => {
                const nextStart =
                  c.startMs >= safeDur - 300 ? Math.round(safeDur * 0.12) : c.startMs;
                const nextDur = Math.max(
                  300,
                  Math.min(c.durationMs, Math.max(300, safeDur - nextStart))
                );
                return { ...c, startMs: nextStart, durationMs: nextDur };
              }),
            };
          }
          if (track.id === 'V2') {
            if (opts?.clearDemoAudio) {
              // Clear demo B-roll overlay placeholder when user loads their own clip
              return { ...track, clips: track.clips.filter((c) => c.id !== 'v2-overlay-1') };
            }
            return {
              ...track,
              clips: track.clips.map((c) => {
                const nextStart =
                  c.startMs >= safeDur - 300 ? Math.round(safeDur * 0.12) : c.startMs;
                const nextDur = Math.max(
                  300,
                  Math.min(c.durationMs, Math.max(300, safeDur - nextStart))
                );
                return { ...c, startMs: nextStart, durationMs: nextDur };
              }),
            };
          }
          return track;
        }),
      }));
    },
    []
  );

  // Extract real mono PCM waveform from an imported media file using Web Audio decodeAudioData
  const extractRealAudioFromFile = useCallback(
    async (file: File): Promise<{ pcm: Float32Array; durationMs: number } | null> => {
      const AudioCtxCtor =
        typeof window !== 'undefined'
          ? window.AudioContext ||
            (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
          : undefined;
      if (!AudioCtxCtor) return null;
      const tempCtx = new AudioCtxCtor();
      try {
        const arrayBuffer = await file.arrayBuffer();
        const decoded = await tempCtx.decodeAudioData(arrayBuffer.slice(0));
        if (!decoded || decoded.length === 0 || decoded.numberOfChannels === 0) {
          return null;
        }
        const len = decoded.length;
        const chCount = decoded.numberOfChannels;
        const mono = new Float32Array(len);
        for (let ch = 0; ch < chCount; ch++) {
          const data = decoded.getChannelData(ch);
          for (let i = 0; i < len; i++) {
            mono[i] += data[i] / chCount;
          }
        }
        return { pcm: mono, durationMs: Math.max(1000, Math.round(decoded.duration * 1000)) };
      } catch {
        // Video has no audio stream or unsupported audio codec — leave audio lanes cleanly empty
        return null;
      } finally {
        void tempCtx.close().catch(() => {});
      }
    },
    []
  );

  // Scrubbing video element when paused
  const handleScrub = useCallback(
    (ms: number) => {
      const clamped = Math.max(0, Math.min(timelineDurationMs, ms));
      setPlayheadMs(clamped);
      if (mediaKind === 'video' && videoRef.current) {
        videoRef.current.currentTime = clamped / 1000;
      }
    },
    [timelineDurationMs, mediaKind]
  );

  const resetForCleanUserMedia = useCallback(() => {
    // 1. Neutral transform (scale: 1.0, rotation: 0°, no floating/tilted borders)
    setBaseTransform({
      x: 0,
      y: 0,
      scale: 1,
      rotation: 0,
      opacity: 1,
      blendMode: 'normal',
      cropTop: 0,
      cropBottom: 0,
      cropLeft: 0,
      cropRight: 0,
    });
    setKeyframesEnabled(false);
    // 2. Neutral full-color pipeline (no LUT, no desaturation, no chroma key, no mask)
    setGrade({ ...DEFAULT_COLOR_GRADE });
    setBaseVignette(0);
    setBaseBlurPx(0);
    setLutPresetId('none');
    setChromaKey({ ...DEFAULT_CHROMA_KEY, enabled: false });
    setMaskEnabled(false);
    // 3. Hide/clear demo text overlays so user video is completely unobstructed
    setTitleTextDraft(null);
    setTitleSubtitleDraft(null);
    runTimelineCommand(
      new UpdateTitleOverlayCommand({ enabled: false, text: '', subtitle: '' }, 'Clear Title Overlay')
    );
    setCaptionsEnabled(false);
    setCaptionsText('');
  }, [runTimelineCommand]);

  const handleLoadMedia = (file: File) => {
    const url = URL.createObjectURL(file);
    const itemId = `media-${Date.now().toString(36)}`;
    const isVideo = file.type.startsWith('video/') || /\.(mp4|mov|webm|m4v|mkv)$/i.test(file.name);
    const isImage = !isVideo && file.type.startsWith('image/');

    resetForCleanUserMedia();
    setMediaUrl(url);
    setPosterUrl(null);
    setMediaName(file.name);
    setProjectTitle(file.name.replace(/\.[^.]+$/, '') || 'My Sequence');
    setActiveMediaId(itemId);
    setPlayheadMs(0);
    setIsPlaying(false);

    // Clear demo audio immediately so fake green sine-wave bars never linger under user footage
    setHasAudio(false);
    setAudioPcm(new Float32Array(0));

    // Immediately add to Media Pool and V1 Main Video track so V1 clip bar is visible right away
    const initialDur = durationMs > 0 ? durationMs : DEMO_DURATION_MS;
    const newItem: MediaPoolItem = {
      id: itemId,
      name: file.name,
      kind: isImage ? 'image' : 'video',
      bin: 'master',
      durationMs: initialDur,
      url,
      thumbnailUrl: isImage ? url : '',
      subtitle: 'User Media',
    };
    setMediaPool((prev) => [newItem, ...prev]);
    syncImportedClipToV1(file.name, initialDur, isImage ? url : undefined, { clearDemoAudio: true });
    setSelectedClip({ trackId: 'V1', clipId: 'v1-main-1' });
    setSelectedClips([{ trackId: 'V1', clipId: 'v1-main-1' }]);

    if (isVideo) {
      setMediaKind('video');
      // Decode real audio stream via Web Audio API; if present, link V1 + A1 with real waveform
      void extractRealAudioFromFile(file).then((decoded) => {
        if (!decoded) return;
        setAudioPcm(decoded.pcm);
        setHasAudio(true);
        syncImportedClipToV1(file.name, decoded.durationMs, undefined, {
          clearDemoAudio: true,
          linkedAudio: true,
        });
      });
    } else if (isImage) {
      setMediaKind('image');
      setDurationMs(DEMO_DURATION_MS);
      setInPointMs(0);
      setOutPointMs(DEMO_DURATION_MS);
      const img = new Image();
      img.src = url;
      img.onload = () => {
        imageRef.current = img;
        const thumb = captureSourceThumbnail(img) ?? undefined;
        if (thumb) {
          setMediaPool((prev) =>
            prev.map((m) => (m.id === itemId ? { ...m, thumbnailUrl: thumb } : m))
          );
          syncImportedClipToV1(file.name, DEMO_DURATION_MS, thumb);
        }
        setVideoFrameTick((t) => t + 1);
      };
    }
  };

  const handleSelectMediaPoolItem = (item: MediaPoolItem) => {
    setActiveMediaId(item.id);
    if (item.kind === 'audio') {
      const pcm = synthesizeSampleAudioPcm(item.audioKind ?? 'ambient-pad', item.durationMs / 1000, 48_000);
      setAudioPcm(pcm);
      setHasAudio(true);
      const newClipId = `aud-${Date.now().toString(36)}`;
      setTimelineState((prev) => ({
        ...prev,
        tracks: prev.tracks.map((t) =>
          t.id === 'A1'
            ? {
                ...t,
                clips: [
                  {
                    id: newClipId,
                    trackId: 'A1',
                    name: item.name,
                    startMs: 0,
                    durationMs: item.durationMs,
                    sourceDurationMs: item.durationMs,
                  },
                ],
              }
            : t
        ),
      }));
      setSelectedClip({ trackId: 'A1', clipId: newClipId });
      setSelectedClips([{ trackId: 'A1', clipId: newClipId }]);
      setInspectorTab('audio');
      return;
    }
    resetForCleanUserMedia();
    setMediaUrl(item.url);
    setPosterUrl(item.thumbnailUrl || null);
    setMediaName(item.name);
    setProjectTitle(item.name.replace(/\.[^.]+$/, '') || 'My Sequence');
    setMediaKind(item.kind === 'image' ? 'image' : 'video');
    setDurationMs(item.durationMs);
    setInPointMs(0);
    setOutPointMs(item.durationMs);
    setPlayheadMs(0);
    if (item.bin === 'stock') {
      const pcm = synthesizeSampleAudioPcm('mountain-wind', item.durationMs / 1000, 48_000);
      setAudioPcm(pcm);
      setHasAudio(true);
      syncImportedClipToV1(item.name, item.durationMs, item.thumbnailUrl, {
        clearDemoAudio: true,
        linkedAudio: true,
      });
    } else {
      syncImportedClipToV1(item.name, item.durationMs, item.thumbnailUrl);
    }
    setSelectedClip({ trackId: 'V1', clipId: 'v1-main-1' });
    setSelectedClips([{ trackId: 'V1', clipId: 'v1-main-1' }]);
    setVideoFrameTick((t) => t + 1);
  };

  const handleUploadLut = async (file: File) => {
    try {
      const text = await file.text();
      const parsed = parseCubeLut(text);
      setCustomLut(parsed);
      setLutPresetId('custom');
      setLutError(null);
    } catch (err: unknown) {
      setLutError(err instanceof Error ? err.message : 'Failed to parse .cube file');
    }
  };

  const handleAddScaleKeyframe = () => {
    setKeyframesEnabled(true);
    const t = Math.round(playheadMs);
    setScaleKeyframes((prev) => {
      const existing = prev.findIndex((k) => Math.abs(k.timeMs - t) < 120);
      if (existing >= 0 && prev.length > 1) {
        return prev.filter((_, idx) => idx !== existing);
      }
      const nextKf: Keyframe<number> = { timeMs: t, value: 1.08, easing: 'easeInOut' };
      return [...prev, nextKf].sort((a, b) => a.timeMs - b.timeMs);
    });
  };

  const handleAutoNormalize = () => {
    ensureAudioStripNodes();
    const gainDb = computeTargetGainDb(
      loudness.integratedLufs,
      LOUDNESS_TARGETS.youtube,
      loudness.peakDbfs,
      -1
    );
    setAudioStrip((prev) => ({
      ...prev,
      gainDb: Number(gainDb.toFixed(1)),
      muted: false,
    }));
  };

  const handleReSynthesizePcm = (gainScale: number) => {
    setAudioPcm(createDemoAudioPcm(durationMs / 1000, 48_000).map((v) => v * gainScale));
  };

  const handleAutoCaptions = async () => {
    if (autoCaptionRunning) return;
    setAutoCaptionRunning(true);
    setAutoCaptionError(null);
    setAutoCaptionNotice(null);
    setAutoCaptionProgress({
      phase: 'downloading',
      percent: 5,
      message: 'Extracting 16 kHz mono audio…',
    });

    try {
      let pcm16k: Float32Array;
      if (voiceDenoise.enabled && cleanedAudioPcm && cleanedAudioPcm.length > 0) {
        pcm16k = resampleMonoPcm(cleanedAudioPcm, 48_000);
      } else if (mediaKind === 'video' && mediaUrl) {
        try {
          pcm16k = await extractMono16kPcmFromUrl(mediaUrl);
          if (voiceDenoise.enabled && voiceDenoiseEngineRef.current) {
            pcm16k = await voiceDenoiseEngineRef.current.processPcm(
              pcm16k,
              16_000,
              voiceDenoise.strength
            );
          }
        } catch {
          // Fallback to active PCM if uploaded video has no audio track
          pcm16k = resampleMonoPcm(activeAudioPcm, 48_000);
        }
      } else {
        pcm16k = resampleMonoPcm(activeAudioPcm, 48_000);
      }

      if (!whisperAdapterRef.current) {
        whisperAdapterRef.current = createWhisperWorkerAdapter();
      }

      const res = await whisperAdapterRef.current.transcribe(pcm16k, {
        language: 'en',
        onProgress: (ev) => setAutoCaptionProgress(ev),
      });

      if (res.cues.length > 0) {
        setCaptionsText(formatSrt(res.cues));
      }
      if (res.notice) {
        setAutoCaptionNotice(res.notice);
      }
    } catch (err: unknown) {
      setAutoCaptionError(err instanceof Error ? err.message : String(err));
    } finally {
      setAutoCaptionRunning(false);
    }
  };

  const handleDownloadCaptions = (format: 'srt' | 'vtt') => {
    const content = format === 'srt' ? formatSrt(captionCues) : formatVtt(captionCues);
    const mime =
      format === 'srt' ? 'application/x-subrip;charset=utf-8' : 'text/vtt;charset=utf-8';
    const blob = new Blob([content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${mediaName.replace(/\.[^.]+$/, '') || 'captions'}.${format}`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const playheadFraction = durationMs > 0 ? playheadMs / durationMs : 0;

  return (
    <div
      ref={rootRef}
      className="cutv2-root"
      style={{
        background: '#09090b',
        color: '#f8fafc',
        display: 'flex',
        flexDirection: 'column',
        fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
      }}
    >
      <style>{`
        .cutv2-root {
          --nle-bg: #09090b;
          --nle-panel: #111113;
          --nle-control: #171717;
          --nle-border: #27272a;
          height: 100vh;
          max-height: 100vh;
          overflow: hidden;
        }
        .cutv2-header {
          height: 44px;
          min-height: 44px;
          padding: 0 12px;
          background: #111113;
          border-bottom: 1px solid #27272a;
          display: grid;
          grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
          align-items: center;
          gap: 10px;
          flex-shrink: 0;
        }
        .cutv2-main {
          flex: 1;
          display: grid;
          grid-template-columns: auto minmax(0, 1fr) 316px;
          min-height: 0;
          overflow: hidden;
          background: #09090b;
        }
        .cutv2-left-collapsed {
          width: 36px;
          min-width: 36px;
          flex-shrink: 0;
          background: #111113;
          border-right: 1px solid #27272a;
          display: flex;
          flex-direction: column;
          align-items: center;
          padding-top: 8px;
        }
        .cutv2-left-column {
          width: 288px;
          min-width: 288px;
          flex-shrink: 0;
          background: #111113;
          border-right: 1px solid #27272a;
          display: flex;
          flex-direction: column;
          min-height: 0;
          overflow: hidden;
        }
        .cutv2-media-pool {
          flex: 1.15;
          min-height: 200px;
          display: flex;
          flex-direction: column;
          border-bottom: 1px solid #27272a;
          overflow: hidden;
        }
        .cutv2-effects-library {
          flex: 1;
          min-height: 200px;
          display: flex;
          flex-direction: column;
          overflow: hidden;
        }
        .cutv2-panel-header {
          height: 32px;
          padding: 0 9px;
          border-bottom: 1px solid #27272a;
          background: #111113;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 6px;
          flex-shrink: 0;
        }
        .cutv2-panel-title {
          font-size: 11px;
          font-weight: 600;
          color: #e4e4e7;
          letter-spacing: 0.01em;
          white-space: nowrap;
        }
        .cutv2-split-body {
          flex: 1;
          min-height: 0;
          display: flex;
          overflow: hidden;
        }
        .cutv2-sub-nav {
          width: 96px;
          min-width: 96px;
          flex-shrink: 0;
          border-right: 1px solid #27272a;
          background: #0d0d10;
          padding: 5px 4px;
          display: flex;
          flex-direction: column;
          gap: 2px;
          overflow-y: auto;
        }
        .cutv2-sub-nav-item {
          display: flex;
          align-items: center;
          gap: 5px;
          padding: 5px 6px;
          border-radius: 4px;
          border: none;
          background: transparent;
          color: #a1a1aa;
          font-size: 10.5px;
          font-weight: 500;
          text-align: left;
          cursor: pointer;
          white-space: nowrap;
          overflow: hidden;
          text-overflow: ellipsis;
        }
        .cutv2-sub-nav-item:hover {
          background: #171717;
          color: #f4f4f5;
        }
        .cutv2-sub-nav-item.active {
          background: #1e293b;
          color: #fafafa;
        }
        .cutv2-media-grid {
          flex: 1;
          min-width: 0;
          padding: 6px;
          display: grid;
          grid-template-columns: repeat(2, minmax(0, 1fr));
          align-content: start;
          gap: 5px;
          overflow-y: auto;
        }
        .cutv2-fx-list {
          flex: 1;
          min-width: 0;
          padding: 6px;
          display: flex;
          flex-direction: column;
          gap: 4px;
          overflow-y: auto;
        }
        .cutv2-fx-item {
          display: flex;
          align-items: center;
          gap: 6px;
          padding: 6px 7px;
          border-radius: 4px;
          border: 1px solid #27272a;
          background: #171717;
          color: #d4d4d8;
          font-size: 10.5px;
          font-weight: 500;
          text-align: left;
          cursor: pointer;
        }
        .cutv2-fx-item:hover {
          background: #222226;
          border-color: #3f3f46;
          color: #fafafa;
        }
        .cutv2-left {
          display: flex;
          flex-direction: column;
          min-width: 0;
          min-height: 0;
          background: #09090b;
        }
        .cutv2-preview-area {
          flex: 1;
          display: flex;
          flex-direction: column;
          min-height: 0;
          background: #09090b;
        }
        .cutv2-stage-wrap {
          flex: 1 1 0;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 4px 10px 4px;
          min-height: 150px;
          overflow: hidden;
          background: #09090b;
        }
        .cutv2-transport {
          display: grid;
          grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
          align-items: center;
          gap: 10px;
          padding: 6px 14px 7px;
          background: #111113;
          border-top: 1px solid #27272a;
          flex-shrink: 0;
        }
        .cutv2-timeline {
          background: #111113;
          display: flex;
          flex-direction: column;
          flex-shrink: 0;
        }
        .cutv2-inspector {
          background: #111113;
          border-left: 1px solid #27272a;
          display: flex;
          flex-direction: column;
          min-width: 0;
          min-height: 0;
          overflow: hidden;
        }
        .cutv2-section-header {
          width: 100%;
          display: flex;
          align-items: center;
          justify-content: space-between;
          padding: 6px 8px;
          border-radius: 5px;
          border: 1px solid #27272a;
          background: #171717;
          color: #e4e4e7;
          font-size: 11px;
          font-weight: 600;
          cursor: pointer;
        }
        .cutv2-icon-btn {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          height: 28px;
          min-width: 28px;
          padding: 0 7px;
          border-radius: 5px;
          border: 1px solid #27272a;
          background: #171717;
          color: #d4d4d8;
          font-size: 11.5px;
          font-weight: 500;
          cursor: pointer;
          transition: background 120ms ease, border-color 120ms ease, color 120ms ease;
        }
        .cutv2-icon-btn:hover:not(:disabled) {
          background: #222226;
          border-color: #3f3f46;
          color: #fafafa;
        }
        .cutv2-icon-btn:disabled {
          opacity: 0.42;
          cursor: not-allowed;
        }
        .cutv2-mono {
          font-family: "JetBrains Mono", ui-monospace, SFMono-Regular, Menlo, monospace;
          font-variant-numeric: tabular-nums;
        }
        @media (max-width: 1199px) {
          .cutv2-root {
            height: auto;
            max-height: none;
            overflow: visible;
          }
          .cutv2-header {
            grid-template-columns: minmax(0, 1fr) auto;
          }
          .cutv2-header-center {
            display: none !important;
          }
          .cutv2-main {
            grid-template-columns: auto minmax(0, 1fr);
            overflow: visible;
          }
          .cutv2-left-column {
            width: 214px;
            min-width: 214px;
            max-height: 480px;
          }
          .cutv2-sub-nav {
            width: 78px;
            min-width: 78px;
          }
          .cutv2-inspector {
            grid-column: 1 / -1;
            border-left: none;
            border-top: 1px solid #27272a;
          }
          .cutv2-mixer {
            display: none !important;
          }
          .cutv2-transport {
            grid-template-columns: 1fr;
            justify-items: center;
            gap: 6px;
          }
        }
        @media (max-width: 720px) {
          .cutv2-header {
            height: auto;
            padding: 8px 10px;
            display: flex;
            flex-wrap: wrap;
          }
        }
      `}</style>

      {/* Offscreen hardware-decoded video element & file inputs (kept rendered at 1px for reliable decoding) */}
      {mediaKind === 'video' && mediaUrl && (
        <video
          ref={videoRef}
          crossOrigin="anonymous"
          src={mediaUrl}
          muted={audioStrip.muted}
          preload="auto"
          playsInline
          style={{
            position: 'fixed',
            left: -9999,
            top: -9999,
            width: 2,
            height: 2,
            opacity: 0.001,
            pointerEvents: 'none',
          }}
          onLoadedMetadata={(e) => {
            const vid = e.currentTarget;
            if (Number.isFinite(vid.duration) && vid.duration > 0) {
              const dur = Math.round(vid.duration * 1000);
              setDurationMs(dur);
              setInPointMs(0);
              setOutPointMs(dur);
              setMediaPool((prev) =>
                prev.map((m) => (m.id === activeMediaId ? { ...m, durationMs: dur } : m))
              );
              syncImportedClipToV1(mediaName, dur);
            }
          }}
          onLoadedData={(e) => {
            const vid = e.currentTarget;
            const thumb = captureSourceThumbnail(vid) ?? undefined;
            const dur =
              Number.isFinite(vid.duration) && vid.duration > 0
                ? Math.round(vid.duration * 1000)
                : durationMs;
            if (thumb) {
              setMediaPool((prev) =>
                prev.map((m) => (m.id === activeMediaId ? { ...m, thumbnailUrl: thumb, durationMs: dur } : m))
              );
              syncImportedClipToV1(mediaName, dur, thumb);
            }
            setVideoFrameTick((t) => t + 1);
          }}
          onCanPlay={() => setVideoFrameTick((t) => t + 1)}
          onSeeked={() => setVideoFrameTick((t) => t + 1)}
        />
      )}
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*,image/*"
        data-testid="cutv2-file-input"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) handleLoadMedia(f);
          e.target.value = '';
        }}
      />
      <input
        ref={lutInputRef}
        type="file"
        accept=".cube,text/plain"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) void handleUploadLut(f);
          e.target.value = '';
        }}
      />

      {/* Compact 44px Top Header Bar */}
      <header className="cutv2-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
          <Link
            to="/"
            title="Studio Home"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              height: 28,
              padding: '0 8px',
              borderRadius: 5,
              border: '1px solid #27272a',
              background: '#171717',
              color: '#e4e4e7',
              fontSize: 12,
              fontWeight: 500,
              textDecoration: 'none',
              flexShrink: 0,
            }}
          >
            <Home size={13} /> Studio Home
          </Link>

          <span style={{ width: 1, height: 16, background: '#27272a', flexShrink: 0 }} />

          <span
            style={{
              fontWeight: 600,
              fontSize: 13,
              color: '#fafafa',
              letterSpacing: '-0.01em',
              whiteSpace: 'nowrap',
            }}
          >
            Gleedwave Cut
          </span>

          <span
            style={{
              fontSize: 12,
              color: '#71717a',
              whiteSpace: 'nowrap',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              maxWidth: 140,
            }}
            title={mediaName}
          >
            {mediaName}
          </span>

          <span
            data-testid="renderer-backend-badge"
            title={
              rendererBackend === 'webgl2'
                ? 'Single-pass WebGL2 GPU renderer active'
                : 'Canvas2D CPU fallback renderer active'
            }
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              fontSize: 10,
              fontWeight: 600,
              letterSpacing: '0.04em',
              textTransform: 'uppercase',
              padding: '2px 7px',
              borderRadius: 4,
              border: '1px solid #27272a',
              background: '#171717',
              color: rendererBackend === 'webgl2' ? '#6ee7b7' : '#fcd34d',
              flexShrink: 0,
            }}
          >
            <span
              style={{
                width: 6,
                height: 6,
                borderRadius: '50%',
                background: rendererBackend === 'webgl2' ? '#10b981' : '#f59e0b',
              }}
            />
            {rendererBackend === 'webgl2' ? 'WebGL2' : 'CPU'}
          </span>
        </div>

        {/* Centered Project Title */}
        <div
          className="cutv2-header-center"
          style={{ display: 'flex', alignItems: 'center', gap: 6, justifyContent: 'center' }}
        >
          <span style={{ fontSize: 12.5, fontWeight: 600, color: '#e4e4e7', whiteSpace: 'nowrap' }}>
            {projectTitle}
          </span>
          <span style={{ fontSize: 11, color: '#71717a' }}>· Edited</span>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 6, flexShrink: 0 }}>
          <button
            type="button"
            className="cutv2-icon-btn"
            data-testid="header-undo-btn"
            onClick={handleUndo}
            disabled={!canUndo}
            title="Undo (Ctrl/Cmd+Z)"
            aria-label="Undo"
          >
            <Undo2 size={13} />
          </button>
          <button
            type="button"
            className="cutv2-icon-btn"
            data-testid="header-redo-btn"
            onClick={handleRedo}
            disabled={!canRedo}
            title="Redo (Ctrl/Cmd+Shift+Z / Ctrl+Y)"
            aria-label="Redo"
          >
            <Redo2 size={13} />
          </button>

          <span style={{ width: 1, height: 16, background: '#27272a', margin: '0 2px' }} />

          <Link
            to="/cut-legacy"
            title="Switch to the classic Cut editor"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              height: 28,
              padding: '0 9px',
              borderRadius: 5,
              border: '1px solid #27272a',
              background: 'transparent',
              color: '#a1a1aa',
              fontSize: 11.5,
              fontWeight: 500,
              textDecoration: 'none',
              whiteSpace: 'nowrap',
            }}
          >
            Classic editor
          </Link>

          <button
            type="button"
            className="cutv2-icon-btn"
            onClick={() => void toggleFullscreen()}
            title="Full Screen (F / Esc)"
            aria-label="Full Screen"
          >
            {isFullscreen ? <Minimize2 size={13} /> : <Maximize2 size={13} />}
          </button>

          <button
            type="button"
            onClick={() => setExportOpen(true)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
              height: 28,
              padding: '0 12px',
              borderRadius: 5,
              border: '1px solid #2563eb',
              background: '#2563eb',
              color: '#ffffff',
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
              whiteSpace: 'nowrap',
            }}
          >
            <Download size={13} /> Export
          </button>
        </div>
      </header>

      {/* Main Pro NLE 3-Pane Workspace: Stacked Left Panels | Center Monitor + Timeline/Mixer | Right Inspector */}
      <main className="cutv2-main">
        <ProLeftPanels
          collapsed={leftPanelsCollapsed}
          onToggleCollapse={() => setLeftPanelsCollapsed((c) => !c)}
          mediaPool={mediaPool}
          activeMediaId={activeMediaId}
          trackCount={timelineState.tracks.length}
          captionsCount={captionCues.length}
          autoCaptionRunning={autoCaptionRunning}
          cleanVoiceEnabled={voiceDenoise.enabled}
          onSelectMediaItem={handleSelectMediaPoolItem}
          onAddMediaToTimeline={handleSelectMediaPoolItem}
          onLoadMedia={() => fileInputRef.current?.click()}
          onDropExternalFiles={handleDropExternalFiles}
          onAddEffectLayer={(preset, customName) => handleAddEffectLayer(preset, customName)}
          onApplyTitlePreset={(preset, customLabel) => {
            setTitleTextDraft(null);
            handleCommitTitleOverlay(
              {
                enabled: true,
                preset,
                text: customLabel ?? (titleText || 'Title Card'),
              },
              `Apply Title ${customLabel ?? preset}`
            );
            setInspectorTab('graphics');
          }}
          onSelectLutPreset={(id) => {
            setLutPresetId(id);
            setInspectorTab('color');
          }}
          onRunAutoCaptions={() => {
            setCaptionsEnabled(true);
            setInspectorTab('graphics');
            void handleAutoCaptions();
          }}
          onOpenInspectorTab={(tab) => setInspectorTab(tab)}
        />

        {/* Center: Compact 16:9 Preview Monitor + Transport + Resizable Timeline & Audio Mixer */}
        <div className="cutv2-left">
          {/* Preview Monitor Section */}
          <section className="cutv2-preview-area">
            {/* Monitor utility strip: Status | Playback Quality | Framing Zoom | Safe Margins */}
            <div
              style={{
                height: 28,
                padding: '0 10px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 6,
                borderBottom: '1px solid #27272a',
                background: '#09090b',
                flexShrink: 0,
              }}
            >
              <span
                className="cutv2-mono"
                data-testid="monitor-status-readout"
                style={{ fontSize: 10, color: '#a1a1aa', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}
              >
                {projectSettings.resolution} · {projectSettings.fps}fps · Scale{' '}
                {evaluatedTransform.scaleX.toFixed(2)}x · Rot {evaluatedTransform.rotation.toFixed(1)}°
                {evaluatedFx.hasActiveFx ? ' · FX Active' : ''}
              </span>

              <div style={{ display: 'flex', alignItems: 'center', gap: 5, flexShrink: 0 }}>
                {/* Playback Quality Toggle (Full / 1/2 / 1/4) */}
                <div
                  data-testid="playback-quality-group"
                  style={{ display: 'inline-flex', borderRadius: 4, border: '1px solid #27272a', overflow: 'hidden' }}
                >
                  {(
                    [
                      ['full', 'Full'],
                      ['half', '1/2'],
                      ['quarter', '1/4'],
                    ] as const
                  ).map(([qId, qLabel]) => (
                    <button
                      key={qId}
                      type="button"
                      data-testid={`quality-${qId}`}
                      onClick={() => setPlaybackQuality(qId)}
                      title={`Preview playback quality: ${qLabel}`}
                      style={{
                        height: 20,
                        padding: '0 6px',
                        border: 'none',
                        background: playbackQuality === qId ? '#2563eb' : '#111113',
                        color: playbackQuality === qId ? '#ffffff' : '#a1a1aa',
                        fontSize: 9.5,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      {qLabel}
                    </button>
                  ))}
                </div>

                {/* Monitor Framing Zoom (Fit / 50% / 75% / 100%) */}
                <select
                  aria-label="Monitor zoom"
                  data-testid="monitor-zoom-select"
                  value={monitorZoom}
                  onChange={(e) => setMonitorZoom(e.target.value as 'fit' | '50' | '75' | '100')}
                  style={{
                    height: 20,
                    padding: '0 5px',
                    borderRadius: 4,
                    border: '1px solid #27272a',
                    background: '#111113',
                    color: '#e4e4e7',
                    fontSize: 10,
                  }}
                >
                  <option value="fit">Fit</option>
                  <option value="50">50%</option>
                  <option value="75">75%</option>
                  <option value="100">100%</option>
                </select>

                {/* Safe Margins / Rule-of-Thirds Grid Toggle */}
                <button
                  type="button"
                  data-testid="toggle-safe-margins"
                  aria-pressed={showSafeMargins}
                  onClick={() => setShowSafeMargins((s) => !s)}
                  title="Toggle Broadcast Safe Margins & Rule-of-Thirds Grid"
                  style={{
                    height: 20,
                    padding: '0 7px',
                    borderRadius: 4,
                    border: '1px solid',
                    borderColor: showSafeMargins ? '#06b6d4' : '#27272a',
                    background: showSafeMargins ? 'rgba(6, 182, 212, 0.22)' : '#111113',
                    color: showSafeMargins ? '#67e8f9' : '#d4d4d8',
                    fontSize: 9.5,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  Guides
                </button>
              </div>
            </div>

            {/* Clean 16:9 Canvas Stage (capped cleanly so timeline gets generous space) */}
            <div className="cutv2-stage-wrap">
              <div
                ref={previewFrameRef}
                style={{
                  position: 'relative',
                  height: monitorZoom === 'fit' ? '100%' : `${monitorZoom}%`,
                  maxHeight: '100%',
                  maxWidth: '100%',
                  aspectRatio: '16 / 9',
                  background:
                    effectiveChromaKey.enabled || maskEnabled
                      ? 'repeating-conic-gradient(#18181b 0% 25%, #09090b 0% 50%) 50% / 18px 18px'
                      : '#000000',
                  borderRadius: 4,
                  border: '1px solid #27272a',
                  overflow: 'hidden',
                }}
              >
                <canvas
                  ref={canvasRef}
                  data-testid="preview-canvas"
                  width={PREVIEW_W}
                  height={PREVIEW_H}
                  style={{
                    width: '100%',
                    height: '100%',
                    display: 'block',
                    objectFit: previewFit === 'fit' ? 'contain' : 'cover',
                  }}
                />

                {/* Broadcast Safe Margins & Rule-of-Thirds Grid Overlay */}
                {showSafeMargins && (
                  <svg
                    data-testid="safe-margins-overlay"
                    viewBox="0 0 100 100"
                    preserveAspectRatio="none"
                    style={{
                      position: 'absolute',
                      inset: 0,
                      width: '100%',
                      height: '100%',
                      pointerEvents: 'none',
                      zIndex: 6,
                    }}
                  >
                    {/* Action Safe (90%) */}
                    <rect x="5" y="5" width="90" height="90" fill="none" stroke="rgba(6, 182, 212, 0.55)" strokeWidth="0.35" strokeDasharray="1.5 1" />
                    {/* Title Safe (80%) */}
                    <rect x="10" y="10" width="80" height="80" fill="none" stroke="rgba(250, 204, 21, 0.55)" strokeWidth="0.35" strokeDasharray="1.5 1" />
                    {/* Rule of Thirds */}
                    <line x1="33.33" y1="0" x2="33.33" y2="100" stroke="rgba(255,255,255,0.2)" strokeWidth="0.25" />
                    <line x1="66.66" y1="0" x2="66.66" y2="100" stroke="rgba(255,255,255,0.2)" strokeWidth="0.25" />
                    <line x1="0" y1="33.33" x2="100" y2="33.33" stroke="rgba(255,255,255,0.2)" strokeWidth="0.25" />
                    <line x1="0" y1="66.66" x2="100" y2="66.66" stroke="rgba(255,255,255,0.2)" strokeWidth="0.25" />
                    {/* Center Crosshair */}
                    <line x1="48" y1="50" x2="52" y2="50" stroke="rgba(6, 182, 212, 0.8)" strokeWidth="0.35" />
                    <line x1="50" y1="48" x2="50" y2="52" stroke="rgba(6, 182, 212, 0.8)" strokeWidth="0.35" />
                  </svg>
                )}

                {/* Center Snap Guides during Interactive Title Drag */}
                {titleDragDraft?.snapX && (
                  <div
                    data-testid="title-snap-guide-x"
                    style={{
                      position: 'absolute',
                      top: 0,
                      bottom: 0,
                      left: '50%',
                      width: 1,
                      background: '#06b6d4',
                      pointerEvents: 'none',
                      zIndex: 8,
                    }}
                  />
                )}
                {titleDragDraft?.snapY && (
                  <div
                    data-testid="title-snap-guide-y"
                    style={{
                      position: 'absolute',
                      left: 0,
                      right: 0,
                      top: '50%',
                      height: 1,
                      background: '#06b6d4',
                      pointerEvents: 'none',
                      zIndex: 8,
                    }}
                  />
                )}

                {/* Direct Interactive On-Screen Draggable & Resizable Title Overlay */}
                {titleEnabled && titleText.trim().length > 0 && titleAnim.visible && (
                  <div
                    data-testid="preview-title-overlay"
                    data-title-x={activeTitleX.toFixed(3)}
                    data-title-y={activeTitleY.toFixed(3)}
                    data-title-scale={activeTitleScale.toFixed(2)}
                    onPointerDown={(e) => {
                      if (e.button !== 0) return;
                      e.stopPropagation();
                      e.preventDefault();
                      const stage = previewFrameRef.current;
                      if (!stage) return;
                      const rect = stage.getBoundingClientRect();
                      const startClientX = e.clientX;
                      const startClientY = e.clientY;
                      const startX = activeTitleX;
                      const startY = activeTitleY;
                      let latestX = startX;
                      let latestY = startY;

                      const onMove = (ev: PointerEvent) => {
                        let nx = Math.max(0.06, Math.min(0.94, startX + (ev.clientX - startClientX) / Math.max(1, rect.width)));
                        let ny = Math.max(0.08, Math.min(0.92, startY + (ev.clientY - startClientY) / Math.max(1, rect.height)));
                        const snapX = Math.abs(nx - 0.5) < 0.025;
                        const snapY = Math.abs(ny - 0.5) < 0.025;
                        if (snapX) nx = 0.5;
                        if (snapY) ny = 0.5;
                        latestX = nx;
                        latestY = ny;
                        setTitleDragDraft({ x: nx, y: ny, scale: activeTitleScale, snapX, snapY });
                      };
                      const onUp = () => {
                        window.removeEventListener('pointermove', onMove);
                        window.removeEventListener('pointerup', onUp);
                        setTitleDragDraft(null);
                        if (Math.abs(latestX - startX) > 0.002 || Math.abs(latestY - startY) > 0.002) {
                          handleCommitTitleOverlay({ x: latestX, y: latestY }, 'Move Title Overlay');
                        }
                      };
                      window.addEventListener('pointermove', onMove);
                      window.addEventListener('pointerup', onUp);
                    }}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      setInspectorTab('graphics');
                      setTimeout(() => titleInputRef.current?.focus(), 0);
                    }}
                    title="Drag to move · Drag corner to resize · Double-click to edit text"
                    style={{
                      position: 'absolute',
                      left: `${activeTitleX * 100}%`,
                      top: `${activeTitleY * 100}%`,
                      transform: `translate(-50%, -50%) translate(${titleAnim.offsetX}px, ${titleAnim.offsetY}px) scale(${(titleAnim.scale * activeTitleScale).toFixed(3)})`,
                      opacity: titleAnim.opacity,
                      background: titleOverlay.style.backgroundColor,
                      color: titleOverlay.style.color,
                      borderRadius: titleOverlay.style.borderRadiusPx,
                      padding: `${Math.round(titleOverlay.style.paddingY * 0.65)}px ${Math.round(titleOverlay.style.paddingX * 0.75)}px`,
                      border: '1px dashed rgba(6, 182, 212, 0.75)',
                      borderLeft: titleOverlay.style.accentColor
                        ? `3px solid ${titleOverlay.style.accentColor}`
                        : '1px dashed rgba(6, 182, 212, 0.75)',
                      textAlign: titleOverlay.style.align,
                      pointerEvents: 'auto',
                      cursor: 'move',
                      userSelect: 'none',
                      maxWidth: '82%',
                      zIndex: 9,
                    }}
                  >
                    <div
                      style={{
                        fontFamily: titleOverlay.style.fontFamily,
                        fontWeight: titleOverlay.style.fontWeight,
                        fontSize: Math.max(13, Math.round(titleOverlay.style.fontSizePx * 0.55)),
                        lineHeight: 1.15,
                      }}
                    >
                      {titleText}
                    </div>
                    {titleSubtitle && titlePreset === 'lowerThird' && (
                      <div style={{ fontSize: 11, color: '#d4d4d8', marginTop: 2 }}>
                        {titleSubtitle}
                      </div>
                    )}
                    {/* Corner Resize Handle (SE) */}
                    <div
                      data-testid="title-resize-handle-se"
                      onPointerDown={(e) => {
                        e.stopPropagation();
                        e.preventDefault();
                        const startX = e.clientX;
                        const startScale = activeTitleScale;
                        let latestScale = startScale;
                        const onMove = (ev: PointerEvent) => {
                          const nextScale = Math.max(0.4, Math.min(3, Number((startScale + (ev.clientX - startX) / 140).toFixed(2))));
                          latestScale = nextScale;
                          setTitleDragDraft({
                            x: activeTitleX,
                            y: activeTitleY,
                            scale: nextScale,
                            snapX: false,
                            snapY: false,
                          });
                        };
                        const onUp = () => {
                          window.removeEventListener('pointermove', onMove);
                          window.removeEventListener('pointerup', onUp);
                          setTitleDragDraft(null);
                          if (Math.abs(latestScale - startScale) > 0.01) {
                            handleCommitTitleOverlay({ scale: latestScale }, 'Resize Title Overlay');
                          }
                        };
                        window.addEventListener('pointermove', onMove);
                        window.addEventListener('pointerup', onUp);
                      }}
                      title="Drag to resize title"
                      style={{
                        position: 'absolute',
                        right: -4,
                        bottom: -4,
                        width: 9,
                        height: 9,
                        borderRadius: 2,
                        background: '#06b6d4',
                        border: '1px solid #09090b',
                        cursor: 'nwse-resize',
                      }}
                    />
                  </div>
                )}

                {/* Active Caption Overlay (only rendered when explicitly enabled) */}
                {captionsEnabled && activeCue && (
                  <div
                    data-testid="preview-caption-overlay"
                    style={{
                      position: 'absolute',
                      left: '50%',
                      bottom: 14,
                      transform: 'translateX(-50%)',
                      background: 'rgba(9, 9, 11, 0.84)',
                      border: '1px solid rgba(255, 255, 255, 0.14)',
                      borderRadius: 4,
                      padding: '4px 10px',
                      color: '#ffffff',
                      fontSize: 13,
                      fontWeight: 600,
                      textAlign: 'center',
                      whiteSpace: 'pre-line',
                      maxWidth: '88%',
                      pointerEvents: 'none',
                    }}
                  >
                    {activeCue.text}
                  </div>
                )}
              </div>
            </div>

            {/* Slim Scrubber Bar */}
            <div
              style={{
                padding: '0 14px 6px',
                background: '#09090b',
                display: 'flex',
                alignItems: 'center',
              }}
            >
              <input
                type="range"
                aria-label="Playhead scrub"
                min={0}
                max={durationMs}
                step={20}
                value={Math.round(playheadMs)}
                onChange={(e) => handleScrub(Number(e.target.value))}
                style={{ width: '100%', accentColor: '#2563eb', cursor: 'pointer', height: 4 }}
              />
            </div>

            {/* Centered Transport Bar */}
            <div className="cutv2-transport">
              {/* Left: In / Out Markers */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 5 }}>
                <button
                  type="button"
                  className="cutv2-icon-btn"
                  onClick={() => setInPointMs(Math.round(playheadMs))}
                  title="Set In Point"
                  style={{ height: 24, padding: '0 7px', fontSize: 11 }}
                >
                  In
                </button>
                <button
                  type="button"
                  className="cutv2-icon-btn"
                  onClick={() => setOutPointMs(Math.round(playheadMs))}
                  title="Set Out Point"
                  style={{ height: 24, padding: '0 7px', fontSize: 11 }}
                >
                  Out
                </button>
                <span className="cutv2-mono" style={{ fontSize: 10.5, color: '#71717a', marginLeft: 4 }}>
                  {(inPointMs / 1000).toFixed(1)}s–{(outPointMs / 1000).toFixed(1)}s
                </span>
              </div>

              {/* Center: Prev / Play-Pause / Next / Loop + Tabular Timecode */}
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <button
                  type="button"
                  className="cutv2-icon-btn"
                  aria-label="Previous"
                  title="Jump to start / step back"
                  onClick={() => handleScrub(Math.max(0, playheadMs - 1000))}
                >
                  <SkipBack size={13} />
                </button>
                <button
                  type="button"
                  aria-label={isPlaying ? 'Pause' : 'Play'}
                  title={isPlaying ? 'Pause' : 'Play'}
                  onClick={() => {
                    ensureAudioStripNodes();
                    setIsPlaying((p) => !p);
                  }}
                  style={{
                    width: 30,
                    height: 28,
                    borderRadius: 5,
                    border: '1px solid #2563eb',
                    background: '#2563eb',
                    color: '#ffffff',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    flexShrink: 0,
                  }}
                >
                  {isPlaying ? <Pause size={13} /> : <Play size={13} />}
                </button>
                <button
                  type="button"
                  className="cutv2-icon-btn"
                  aria-label="Next"
                  title="Step forward"
                  onClick={() => handleScrub(Math.min(durationMs, playheadMs + 1000))}
                >
                  <SkipForward size={13} />
                </button>
                <button
                  type="button"
                  className="cutv2-icon-btn"
                  aria-label="Loop playback"
                  aria-pressed={loopPlayback}
                  title={loopPlayback ? 'Loop enabled' : 'Loop disabled'}
                  onClick={() => setLoopPlayback((v) => !v)}
                  style={{
                    borderColor: loopPlayback ? '#2563eb' : '#27272a',
                    color: loopPlayback ? '#93c5fd' : '#71717a',
                  }}
                >
                  <Repeat size={13} />
                </button>

                <span
                  className="cutv2-mono"
                  style={{
                    fontSize: 12,
                    color: '#e4e4e7',
                    padding: '3px 8px',
                    borderRadius: 4,
                    background: '#09090b',
                    border: '1px solid #27272a',
                    marginLeft: 4,
                    whiteSpace: 'nowrap',
                  }}
                >
                  {formatTimecode(playheadMs, projectSettings.fps)}{' '}
                  <span style={{ color: '#52525b' }}>
                    / {formatTimecode(durationMs, projectSettings.fps)}
                  </span>
                </span>
              </div>

              {/* Right: Subtle Aspect / Fit Controls */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: 4 }}>
                <span style={{ fontSize: 10.5, color: '#71717a', marginRight: 2 }}>
                  {projectSettings.aspectRatio}
                </span>
                <button
                  type="button"
                  className="cutv2-icon-btn"
                  onClick={() => setPreviewFit((f) => (f === 'fit' ? 'fill' : 'fit'))}
                  title="Toggle canvas Fit / Fill"
                  style={{ height: 24, padding: '0 8px', fontSize: 11 }}
                >
                  {previewFit === 'fit' ? 'Fit' : 'Fill'}
                </button>
              </div>
            </div>
          </section>

          {/* Interactive Multi-Track Resizable Timeline (V3 FX / V2 / V1 / A1 / A2 / A3) + Right Audio Mixer */}
          <TimelineDock
            timelineState={timelineState}
            durationMs={timelineDurationMs}
            playheadMs={playheadMs}
            fps={projectSettings.fps}
            mediaName={mediaName}
            selectedClip={selectedClip}
            selectedClips={selectedClips}
            activeTool={activeTool}
            onChangeTool={setActiveTool}
            snapEnabled={snapEnabled}
            timelineZoom={timelineZoom}
            timelineHeight={timelineHeight}
            waveform={waveform}
            hasAudio={hasAudio}
            markers={markers}
            scaleKeyframes={keyframesEnabled ? scaleKeyframes : []}
            rightSlot={
              <AudioMixerPanel
                masterGainDb={audioStrip.gainDb}
                masterMuted={audioStrip.muted}
                isPlaying={isPlaying}
                playheadMs={playheadMs}
                hasAudio={hasAudio}
                onChangeMasterGain={(db) => {
                  ensureAudioStripNodes();
                  setAudioStrip((s) => ({ ...s, gainDb: db }));
                }}
                onToggleMasterMute={() => {
                  ensureAudioStripNodes();
                  setAudioStrip((s) => ({ ...s, muted: !s.muted }));
                }}
              />
            }
            onChangeTimelineHeight={setTimelineHeight}
            onToggleSnap={() => setSnapEnabled((s) => !s)}
            onToggleTrackLock={handleToggleTrackLock}
            onChangeZoom={setTimelineZoom}
            onSelectClip={handleSelectClip}
            onSelectClips={setSelectedClips}
            onSelectAll={handleSelectAll}
            onMoveMultipleClips={handleMoveMultipleClips}
            onAddTrack={handleAddTrack}
            onRemoveTrack={handleRemoveTrack}
            onUpdateTrackSettings={handleUpdateTrackSettings}
            onDropItem={handleDropItem}
            onDropExternalFiles={handleDropExternalFiles}
            hasCopiedAttributes={copiedAttributes !== null}
            onCopyClipAttributes={handleCopyClipAttributes}
            onPasteClipAttributes={handlePasteClipAttributes}
            onNestSelectedClips={handleNestSelectedClips}
            onSetClipAudioFade={handleSetClipAudioFade}
            onRollTrim={handleRollTrim}
            onScrub={handleScrub}
            onSplitSelected={handleSplitSelectedClip}
            onSplitClipAt={handleSplitClipAt}
            onSlipClip={handleSlipClip}
            onDuplicateSelected={handleDuplicateSelectedClip}
            onToggleLinkSelected={handleToggleLinkSelected}
            onAddMarker={handleAddMarker}
            onDeleteSelected={handleDeleteSelectedClip}
            onRippleDeleteSelected={handleRippleDeleteSelected}
            onFreezeFrameSelected={handleFreezeFrameSelected}
            onAddKeyframe={handleAddScaleKeyframe}
            onAddEffectLayer={() => handleAddEffectLayer('colorGrade')}
            onDeleteEffectLayer={handleDeleteEffectLayer}
            onMoveClip={handleMoveClip}
            onTrimClip={handleTrimClip}
            onReorderTrack={handleReorderTrack}
          />
        </div>

        {/* Unified Right Inspector (Video | Color | VFX | Audio | Graphics) */}
        <aside className="cutv2-inspector" data-testid="right-inspector">
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(5, 1fr)',
              borderBottom: '1px solid #27272a',
              background: '#111113',
              flexShrink: 0,
            }}
          >
            {(
              [
                ['video', 'Video', Video],
                ['color', 'Color', Sliders],
                ['vfx', 'VFX', Layers],
                ['audio', 'Audio', Volume2],
                ['graphics', 'Graphics', Type],
              ] as const
            ).map(([id, label, Icon]) => {
              const active = inspectorTab === id;
              return (
                <button
                  key={id}
                  type="button"
                  data-inspector-tab={id}
                  onClick={() => setInspectorTab(id)}
                  style={{
                    display: 'inline-flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 2,
                    height: 40,
                    padding: '0 2px',
                    background: 'transparent',
                    border: 'none',
                    borderBottom: active ? '2px solid #2563eb' : '2px solid transparent',
                    color: active ? '#fafafa' : '#71717a',
                    fontSize: 10,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <Icon size={13} />
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          <div style={{ padding: 10, display: 'flex', flexDirection: 'column', gap: 10, overflowY: 'auto', flex: 1 }}>
            {/* Non-Destructive Effect Layer Controls (shown when an FX Layer clip is selected) */}
            {selectedFxClip && selectedFxClip.clip.effect && (
              <div
                data-testid="inspector-fx-controls"
                style={{
                  padding: 10,
                  borderRadius: 6,
                  border: '1px solid rgba(168, 85, 247, 0.45)',
                  background: 'rgba(147, 51, 234, 0.08)',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                  <span
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 5,
                      fontSize: 11,
                      fontWeight: 700,
                      color: '#e9d5ff',
                      textTransform: 'uppercase',
                      letterSpacing: '0.04em',
                    }}
                  >
                    <Sparkles size={12} /> Effect Layer Controls
                  </span>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, color: '#d8b4fe', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      checked={selectedFxClip.clip.effect.enabled}
                      onChange={(e) =>
                        handleUpdateEffectLayer(selectedFxClip.trackId, selectedFxClip.clip.id, {
                          enabled: e.target.checked,
                        })
                      }
                    />
                    Active
                  </label>
                </div>

                <div style={{ fontSize: 10.5, color: '#a1a1aa' }}>
                  Non-destructive over V2 &amp; V1 ({(selectedFxClip.clip.startMs / 1000).toFixed(1)}s –{' '}
                  {((selectedFxClip.clip.startMs + selectedFxClip.clip.durationMs) / 1000).toFixed(1)}s)
                </div>

                <label style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: 11.5, color: '#e4e4e7', cursor: 'pointer' }}>
                  <span>Chroma Key</span>
                  <input
                    type="checkbox"
                    checked={selectedFxClip.clip.effect.chromaKeyEnabled}
                    onChange={(e) =>
                      handleUpdateEffectLayer(selectedFxClip.trackId, selectedFxClip.clip.id, {
                        chromaKeyEnabled: e.target.checked,
                      })
                    }
                  />
                </label>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                  <label htmlFor="fx-layer-lut-select" style={{ fontSize: 11, color: '#d4d4d8' }}>
                    Film .cube LUT
                  </label>
                  <select
                    id="fx-layer-lut-select"
                    value={selectedFxClip.clip.effect.lutPresetId}
                    onChange={(e) =>
                      handleUpdateEffectLayer(selectedFxClip.trackId, selectedFxClip.clip.id, {
                        lutPresetId: e.target.value,
                      })
                    }
                    style={{
                      padding: '5px 8px',
                      borderRadius: 5,
                      border: '1px solid #27272a',
                      background: '#09090b',
                      color: '#f8fafc',
                      fontSize: 11.5,
                    }}
                  >
                    {Object.entries(BUILTIN_LUTS).map(([id, item]) => (
                      <option key={id} value={id}>
                        {item.label}
                      </option>
                    ))}
                    {customLut && <option value="custom">Custom: {customLut.title || 'LUT'}</option>}
                  </select>
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
                    <span style={{ color: '#d4d4d8' }}>Exposure</span>
                    <span className="cutv2-mono" style={{ color: '#a1a1aa' }}>
                      {selectedFxClip.clip.effect.exposure.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="FX Exposure"
                    min={-2}
                    max={2}
                    step={0.05}
                    value={selectedFxClip.clip.effect.exposure}
                    onChange={(e) =>
                      handleUpdateEffectLayer(selectedFxClip.trackId, selectedFxClip.clip.id, {
                        exposure: Number(e.target.value),
                      })
                    }
                    style={{ accentColor: '#a855f7' }}
                  />
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
                    <span style={{ color: '#d4d4d8' }}>Vignette</span>
                    <span className="cutv2-mono" style={{ color: '#a1a1aa' }}>
                      {selectedFxClip.clip.effect.vignette.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="FX Vignette"
                    min={0}
                    max={1}
                    step={0.05}
                    value={selectedFxClip.clip.effect.vignette}
                    onChange={(e) =>
                      handleUpdateEffectLayer(selectedFxClip.trackId, selectedFxClip.clip.id, {
                        vignette: Number(e.target.value),
                      })
                    }
                    style={{ accentColor: '#a855f7' }}
                  />
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
                    <span style={{ color: '#d4d4d8' }}>Blur (px)</span>
                    <span className="cutv2-mono" style={{ color: '#a1a1aa' }}>
                      {selectedFxClip.clip.effect.blurPx.toFixed(1)}
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="FX Blur (px)"
                    min={0}
                    max={20}
                    step={0.5}
                    value={selectedFxClip.clip.effect.blurPx}
                    onChange={(e) =>
                      handleUpdateEffectLayer(selectedFxClip.trackId, selectedFxClip.clip.id, {
                        blurPx: Number(e.target.value),
                      })
                    }
                    style={{ accentColor: '#a855f7' }}
                  />
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
                    <span style={{ color: '#d4d4d8' }}>Saturation</span>
                    <span className="cutv2-mono" style={{ color: '#a1a1aa' }}>
                      {selectedFxClip.clip.effect.saturation.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    aria-label="FX Saturation"
                    min={0}
                    max={2}
                    step={0.05}
                    value={selectedFxClip.clip.effect.saturation}
                    onChange={(e) =>
                      handleUpdateEffectLayer(selectedFxClip.trackId, selectedFxClip.clip.id, {
                        saturation: Number(e.target.value),
                      })
                    }
                    style={{ accentColor: '#a855f7' }}
                  />
                </div>

                <button
                  type="button"
                  data-testid="inspector-delete-fx-layer"
                  onClick={() =>
                    handleDeleteEffectLayer(selectedFxClip.trackId, selectedFxClip.clip.id)
                  }
                  style={{
                    width: '100%',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 6,
                    height: 28,
                    borderRadius: 5,
                    border: '1px solid rgba(239, 68, 68, 0.45)',
                    background: 'rgba(239, 68, 68, 0.12)',
                    color: '#fca5a5',
                    fontSize: 11.5,
                    fontWeight: 600,
                    cursor: 'pointer',
                    marginTop: 2,
                  }}
                >
                  <Trash2 size={12} /> Delete Effect Layer
                </button>
              </div>
            )}

            {/* VIDEO TAB: Speed/Retime, Quick Edit Tools, Composite, Transform, and Cropping */}
            {inspectorTab === 'video' && (
              <>
                {/* Speed / Retime & Reverse (Ported from FilmCraft / Classic Edit Cut) */}
                {(() => {
                  const activeClipRef =
                    selectedClip ??
                    (() => {
                      const v1 = timelineState.tracks.find((t) => t.id === 'V1');
                      return v1 && v1.clips[0] ? { trackId: v1.id, clipId: v1.clips[0].id } : null;
                    })();
                  const activeClipObj = activeClipRef
                    ? timelineState.tracks
                        .find((t) => t.id === activeClipRef.trackId)
                        ?.clips.find((c) => c.id === activeClipRef.clipId) ?? null
                    : null;
                  const curSpeed = activeClipObj?.speed ?? 1;
                  const curRev = Boolean(activeClipObj?.reversed);

                  return (
                    <div
                      data-testid="inspector-retime-section"
                      style={{
                        padding: 8,
                        borderRadius: 6,
                        border: '1px solid #27272a',
                        background: '#111113',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 8,
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                        <span style={{ fontSize: 10.5, fontWeight: 700, color: '#e4e4e7', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                          Speed &amp; Retime
                        </span>
                        <span className="cutv2-mono" data-testid="retime-speed-value" style={{ fontSize: 11, color: '#60a5fa', fontWeight: 600 }}>
                          {curSpeed.toFixed(2)}x{curRev ? ' · REV' : ''}
                        </span>
                      </div>
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 3 }}>
                        {[0.25, 0.5, 1, 1.5, 2, 4].map((spd) => {
                          const active = Math.abs(curSpeed - spd) < 0.01;
                          return (
                            <button
                              key={spd}
                              type="button"
                              data-testid={`retime-speed-${spd}`}
                              disabled={!activeClipRef}
                              onClick={() => {
                                if (activeClipRef) {
                                  handleSetClipSpeed(activeClipRef.trackId, activeClipRef.clipId, spd, curRev);
                                }
                              }}
                              style={{
                                height: 22,
                                padding: 0,
                                borderRadius: 4,
                                border: '1px solid',
                                borderColor: active ? '#3b82f6' : '#3f3f46',
                                background: active ? 'rgba(37, 99, 235, 0.24)' : '#18181b',
                                color: active ? '#93c5fd' : '#e4e4e7',
                                fontSize: 10,
                                fontWeight: 600,
                                cursor: activeClipRef ? 'pointer' : 'not-allowed',
                              }}
                            >
                              {spd}x
                            </button>
                          );
                        })}
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        <input
                          type="range"
                          aria-label="Clip speed"
                          data-testid="retime-speed-slider"
                          min={0.25}
                          max={4}
                          step={0.05}
                          value={curSpeed}
                          disabled={!activeClipRef}
                          onChange={(e) => {
                            if (activeClipRef) {
                              handleSetClipSpeed(
                                activeClipRef.trackId,
                                activeClipRef.clipId,
                                Number(e.target.value),
                                curRev
                              );
                            }
                          }}
                          style={{ flex: 1, accentColor: '#2563eb' }}
                        />
                        <button
                          type="button"
                          data-testid="retime-reverse-toggle"
                          aria-pressed={curRev}
                          disabled={!activeClipRef}
                          onClick={() => {
                            if (activeClipRef) {
                              handleSetClipSpeed(activeClipRef.trackId, activeClipRef.clipId, curSpeed, !curRev);
                            }
                          }}
                          style={{
                            height: 24,
                            padding: '0 8px',
                            borderRadius: 4,
                            border: '1px solid',
                            borderColor: curRev ? '#3b82f6' : '#3f3f46',
                            background: curRev ? 'rgba(37, 99, 235, 0.24)' : '#18181b',
                            color: curRev ? '#93c5fd' : '#e4e4e7',
                            fontSize: 10.5,
                            fontWeight: 600,
                            cursor: activeClipRef ? 'pointer' : 'not-allowed',
                          }}
                        >
                          Reverse
                        </button>
                      </div>

                      {/* Quick Edit Tools: Freeze Frame, Detach Audio, Auto-Beat Split, Ripple Delete */}
                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 4, paddingTop: 4, borderTop: '1px solid #27272a' }}>
                        <button
                          type="button"
                          data-testid="inspector-freeze-frame-btn"
                          onClick={handleFreezeFrameSelected}
                          style={{
                            height: 24,
                            borderRadius: 4,
                            border: '1px solid #3f3f46',
                            background: '#18181b',
                            color: '#e4e4e7',
                            fontSize: 10.5,
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          Freeze Frame
                        </button>
                        <button
                          type="button"
                          data-testid="inspector-detach-audio-btn"
                          onClick={handleToggleLinkSelected}
                          style={{
                            height: 24,
                            borderRadius: 4,
                            border: '1px solid #3f3f46',
                            background: '#18181b',
                            color: '#e4e4e7',
                            fontSize: 10.5,
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          Detach Audio
                        </button>
                        <button
                          type="button"
                          data-testid="inspector-auto-beat-btn"
                          onClick={handleAutoBeatSplit}
                          style={{
                            height: 24,
                            borderRadius: 4,
                            border: '1px solid #3f3f46',
                            background: '#18181b',
                            color: '#e4e4e7',
                            fontSize: 10.5,
                            fontWeight: 600,
                            cursor: 'pointer',
                          }}
                        >
                          Auto-Beat Split
                        </button>
                        <button
                          type="button"
                          data-testid="inspector-ripple-delete-btn"
                          disabled={!selectedClip}
                          onClick={handleRippleDeleteSelected}
                          style={{
                            height: 24,
                            borderRadius: 4,
                            border: '1px solid rgba(239, 68, 68, 0.45)',
                            background: 'rgba(239, 68, 68, 0.14)',
                            color: '#fca5a5',
                            fontSize: 10.5,
                            fontWeight: 600,
                            cursor: selectedClip ? 'pointer' : 'not-allowed',
                            opacity: selectedClip ? 1 : 0.4,
                          }}
                        >
                          Ripple Delete
                        </button>
                      </div>
                    </div>
                  );
                })()}

                {/* Composite */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <button
                    type="button"
                    className="cutv2-section-header"
                    onClick={() => toggleSection('composite')}
                  >
                    <span>Composite</span>
                    {openSections.composite ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                  </button>
                  {openSections.composite && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '0 4px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: 11.5 }}>
                        <span style={{ color: '#a1a1aa' }}>Blend Mode</span>
                        <select
                          aria-label="Blend Mode"
                          value={baseTransform.blendMode}
                          onChange={(e) =>
                            setBaseTransform((t) => ({
                              ...t,
                              blendMode: e.target.value as 'normal' | 'multiply' | 'screen' | 'overlay',
                            }))
                          }
                          style={{
                            padding: '4px 8px',
                            borderRadius: 5,
                            border: '1px solid #27272a',
                            background: '#09090b',
                            color: '#f8fafc',
                            fontSize: 11,
                          }}
                        >
                          <option value="normal">Normal</option>
                          <option value="multiply">Multiply</option>
                          <option value="screen">Screen</option>
                          <option value="overlay">Overlay</option>
                        </select>
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5 }}>
                          <span style={{ color: '#cbd5e1' }}>Opacity</span>
                          <span className="cutv2-mono" style={{ color: '#94a3b8' }}>
                            {Math.round(baseTransform.opacity * 100)}%
                          </span>
                        </div>
                        <input
                          type="range"
                          aria-label="Opacity"
                          min={0}
                          max={1}
                          step={0.01}
                          value={baseTransform.opacity}
                          onChange={(e) =>
                            setBaseTransform((t) => ({ ...t, opacity: Number(e.target.value) }))
                          }
                          style={{ accentColor: '#2563eb' }}
                        />
                      </div>
                    </div>
                  )}
                </div>

                {/* Transform */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <button
                    type="button"
                    className="cutv2-section-header"
                    onClick={() => toggleSection('transform')}
                  >
                    <span>Transform</span>
                    {openSections.transform ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                  </button>
                  {openSections.transform && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '0 4px' }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: '#cbd5e1', cursor: 'pointer' }}>
                          <input
                            type="checkbox"
                            checked={keyframesEnabled}
                            onChange={(e) => setKeyframesEnabled(e.target.checked)}
                          />
                          Animate Keyframes
                        </label>
                        <button
                          type="button"
                          className="cutv2-icon-btn"
                          onClick={() => {
                            setKeyframesEnabled(false);
                            setBaseTransform((t) => ({
                              ...t,
                              x: 0,
                              y: 0,
                              scale: 1,
                              rotation: 0,
                              opacity: 1,
                            }));
                          }}
                          style={{ height: 22, gap: 4, fontSize: 10.5 }}
                        >
                          <RotateCcw size={10} /> Reset
                        </button>
                      </div>

                      {/* Keyframe Easing Presets & Mini Curve Editor */}
                      <div
                        data-testid="keyframe-curve-editor"
                        style={{
                          padding: 6,
                          borderRadius: 5,
                          background: '#09090b',
                          border: '1px solid #27272a',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: 5,
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 4 }}>
                          <span style={{ fontSize: 10, color: '#a1a1aa', fontWeight: 600 }}>Keyframe Easing</span>
                          <div style={{ display: 'flex', gap: 3 }}>
                            {(
                              [
                                ['linear', 'Lin'],
                                ['easeIn', 'In'],
                                ['easeOut', 'Out'],
                                ['easeInOut', 'InOut'],
                              ] as const
                            ).map(([eId, eLabel]) => (
                              <button
                                key={eId}
                                type="button"
                                data-testid={`easing-${eId}`}
                                onClick={() => {
                                  setKeyframeEasing(eId);
                                  setScaleKeyframes((kfs) =>
                                    kfs.map((k) => ({ ...k, easing: eId }))
                                  );
                                }}
                                style={{
                                  height: 19,
                                  padding: '0 5px',
                                  borderRadius: 3,
                                  border: '1px solid',
                                  borderColor: keyframeEasing === eId ? '#06b6d4' : '#27272a',
                                  background:
                                    keyframeEasing === eId ? 'rgba(6, 182, 212, 0.22)' : '#18181b',
                                  color: keyframeEasing === eId ? '#67e8f9' : '#a1a1aa',
                                  fontSize: 9.5,
                                  fontWeight: 600,
                                  cursor: 'pointer',
                                }}
                              >
                                {eLabel}
                              </button>
                            ))}
                          </div>
                        </div>
                        <svg
                          viewBox="0 0 100 32"
                          style={{ width: '100%', height: 28, display: 'block', background: '#111113', borderRadius: 4 }}
                        >
                          <line x1="6" y1="26" x2="94" y2="26" stroke="#27272a" strokeWidth="0.8" />
                          <line x1="6" y1="6" x2="94" y2="6" stroke="#27272a" strokeWidth="0.8" />
                          <path
                            d={
                              keyframeEasing === 'linear'
                                ? 'M 6 26 L 94 6'
                                : keyframeEasing === 'easeIn'
                                  ? 'M 6 26 C 54 26, 86 20, 94 6'
                                  : keyframeEasing === 'easeOut'
                                    ? 'M 6 26 C 14 12, 46 6, 94 6'
                                    : 'M 6 26 C 42 26, 58 6, 94 6'
                            }
                            fill="none"
                            stroke="#06b6d4"
                            strokeWidth="2"
                            strokeLinecap="round"
                          />
                          <circle cx="6" cy="26" r="2.2" fill="#facc15" />
                          <circle cx="94" cy="6" r="2.2" fill="#facc15" />
                        </svg>
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5 }}>
                          <span style={{ color: '#cbd5e1' }}>Scale</span>
                          <span className="cutv2-mono" style={{ color: '#94a3b8' }}>
                            {baseTransform.scale.toFixed(2)}x
                          </span>
                        </div>
                        <input
                          type="range"
                          aria-label="Scale"
                          min={0.25}
                          max={2.5}
                          step={0.01}
                          value={baseTransform.scale}
                          onChange={(e) =>
                            setBaseTransform((t) => ({ ...t, scale: Number(e.target.value) }))
                          }
                          style={{ accentColor: '#2563eb' }}
                        />
                      </div>

                      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5 }}>
                          <span style={{ color: '#cbd5e1' }}>Rotation Angle</span>
                          <span className="cutv2-mono" style={{ color: '#94a3b8' }}>
                            {baseTransform.rotation.toFixed(1)}°
                          </span>
                        </div>
                        <input
                          type="range"
                          aria-label="Rotation Angle"
                          min={-45}
                          max={45}
                          step={0.5}
                          value={baseTransform.rotation}
                          onChange={(e) =>
                            setBaseTransform((t) => ({ ...t, rotation: Number(e.target.value) }))
                          }
                          style={{ accentColor: '#2563eb' }}
                        />
                      </div>

                      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
                            <span style={{ color: '#cbd5e1' }}>Pos X</span>
                            <span className="cutv2-mono" style={{ color: '#94a3b8' }}>{baseTransform.x}</span>
                          </div>
                          <input
                            type="range"
                            aria-label="Position X"
                            min={-240}
                            max={240}
                            step={2}
                            value={baseTransform.x}
                            onChange={(e) =>
                              setBaseTransform((t) => ({ ...t, x: Number(e.target.value) }))
                            }
                            style={{ accentColor: '#2563eb' }}
                          />
                        </div>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
                            <span style={{ color: '#cbd5e1' }}>Pos Y</span>
                            <span className="cutv2-mono" style={{ color: '#94a3b8' }}>{baseTransform.y}</span>
                          </div>
                          <input
                            type="range"
                            aria-label="Position Y"
                            min={-180}
                            max={180}
                            step={2}
                            value={baseTransform.y}
                            onChange={(e) =>
                              setBaseTransform((t) => ({ ...t, y: Number(e.target.value) }))
                            }
                            style={{ accentColor: '#2563eb' }}
                          />
                        </div>
                      </div>
                    </div>
                  )}
                </div>

                {/* Cropping */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <button
                    type="button"
                    className="cutv2-section-header"
                    onClick={() => toggleSection('cropping')}
                  >
                    <span>Cropping</span>
                    {openSections.cropping ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                  </button>
                  {openSections.cropping && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, padding: '0 4px' }}>
                      {(
                        [
                          ['Top', 'cropTop'],
                          ['Bottom', 'cropBottom'],
                          ['Left', 'cropLeft'],
                          ['Right', 'cropRight'],
                        ] as const
                      ).map(([lbl, key]) => (
                        <div key={key} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
                            <span style={{ color: '#cbd5e1' }}>{lbl}</span>
                            <span className="cutv2-mono" style={{ color: '#94a3b8' }}>
                              {baseTransform[key]}%
                            </span>
                          </div>
                          <input
                            type="range"
                            aria-label={`Crop ${lbl}`}
                            min={0}
                            max={45}
                            step={1}
                            value={baseTransform[key]}
                            onChange={(e) =>
                              setBaseTransform((t) => ({ ...t, [key]: Number(e.target.value) }))
                            }
                            style={{ accentColor: '#2563eb' }}
                          />
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Quick Vignette & Blur */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <button
                    type="button"
                    className="cutv2-section-header"
                    onClick={() => toggleSection('vignetteBlur')}
                  >
                    <span>Vignette &amp; Blur</span>
                    {openSections.vignetteBlur ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                  </button>
                  {openSections.vignetteBlur && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 8, padding: '0 4px' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5 }}>
                          <span style={{ color: '#cbd5e1' }}>Vignette</span>
                          <span className="cutv2-mono" style={{ color: '#94a3b8' }}>
                            {baseVignette.toFixed(2)}
                          </span>
                        </div>
                        <input
                          type="range"
                          aria-label="Vignette"
                          min={0}
                          max={1}
                          step={0.05}
                          value={baseVignette}
                          onChange={(e) => setBaseVignette(Number(e.target.value))}
                          style={{ accentColor: '#2563eb' }}
                        />
                      </div>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5 }}>
                          <span style={{ color: '#cbd5e1' }}>Blur (px)</span>
                          <span className="cutv2-mono" style={{ color: '#94a3b8' }}>
                            {baseBlurPx.toFixed(1)}
                          </span>
                        </div>
                        <input
                          type="range"
                          aria-label="Blur (px)"
                          min={0}
                          max={20}
                          step={0.5}
                          value={baseBlurPx}
                          onChange={(e) => setBaseBlurPx(Number(e.target.value))}
                          style={{ accentColor: '#2563eb' }}
                        />
                      </div>
                    </div>
                  )}
                </div>
              </>
            )}

            {inspectorTab === 'vfx' && (
              <>
                {/* Chroma Key Section */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12, fontWeight: 700, color: '#e2e8f0', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={chromaKey.enabled}
                        onChange={(e) =>
                          setChromaKey((prev) => ({ ...prev, enabled: e.target.checked }))
                        }
                      />
                      Chroma Key
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setChromaKey({ ...DEFAULT_CHROMA_KEY, enabled: chromaKey.enabled })
                      }
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 4,
                        padding: '3px 7px',
                        borderRadius: 6,
                        border: '1px solid #27272a',
                        background: '#09090b',
                        color: '#94a3b8',
                        fontSize: 11,
                        cursor: 'pointer',
                      }}
                    >
                      <RotateCcw size={11} /> Reset
                    </button>
                  </div>

                  {/* Key Color Picker + Green/Blue Quick Swatches */}
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <label htmlFor="cut-v2-key-color" style={{ fontSize: 12, color: '#cbd5e1' }}>
                      Key Color
                    </label>
                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      <button
                        type="button"
                        onClick={() => setChromaKey((prev) => ({ ...prev, keyColor: [0, 177, 64] }))}
                        style={{
                          padding: '3px 7px',
                          borderRadius: 5,
                          border: '1px solid #27272a',
                          background: '#09090b',
                          color: '#4ade80',
                          fontSize: 11,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        Green
                      </button>
                      <button
                        type="button"
                        onClick={() => setChromaKey((prev) => ({ ...prev, keyColor: [0, 71, 187] }))}
                        style={{
                          padding: '3px 7px',
                          borderRadius: 5,
                          border: '1px solid #27272a',
                          background: '#09090b',
                          color: '#60a5fa',
                          fontSize: 11,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        Blue
                      </button>
                      <input
                        id="cut-v2-key-color"
                        type="color"
                        aria-label="Chroma key color"
                        value={rgbToHex(chromaKey.keyColor)}
                        onChange={(e) =>
                          setChromaKey((prev) => ({
                            ...prev,
                            keyColor: hexToRgb(e.target.value),
                          }))
                        }
                        style={{
                          width: 30,
                          height: 24,
                          padding: 0,
                          border: '1px solid #27272a',
                          borderRadius: 5,
                          background: '#09090b',
                          cursor: 'pointer',
                        }}
                      />
                    </div>
                  </div>

                  {(
                    [
                      ['Similarity', chromaKey.similarity, 0, 1, 0.01, (v: number) => setChromaKey((p) => ({ ...p, similarity: v }))],
                      ['Smoothness', chromaKey.smoothness, 0, 0.5, 0.01, (v: number) => setChromaKey((p) => ({ ...p, smoothness: v }))],
                      ['Spill Suppression', chromaKey.spillSuppression, 0, 1, 0.02, (v: number) => setChromaKey((p) => ({ ...p, spillSuppression: v }))],
                    ] as const
                  ).map(([label, value, min, max, step, onChange]) => (
                    <div key={label} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                        <span style={{ color: '#cbd5e1' }}>{label}</span>
                        <span style={{ color: '#94a3b8', fontFamily: 'monospace' }}>{value.toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        aria-label={label}
                        min={min}
                        max={max}
                        step={step}
                        value={value}
                        onChange={(e) => onChange(Number(e.target.value))}
                        style={{ accentColor: '#2563eb' }}
                      />
                    </div>
                  ))}
                </div>

                {/* Mask Section */}
                <div style={{ borderTop: '1px solid #27272a', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 7, fontSize: 12, fontWeight: 700, color: '#e2e8f0', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={maskEnabled}
                        onChange={(e) => setMaskEnabled(e.target.checked)}
                      />
                      Alpha Mask
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, color: '#cbd5e1', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={maskInvert}
                        onChange={(e) => setMaskInvert(e.target.checked)}
                      />
                      Invert
                    </label>
                  </div>

                  {/* Shape Selector */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
                    {(
                      [
                        ['rect', 'Rect'],
                        ['ellipse', 'Ellipse'],
                        ['polygon', 'Polygon'],
                      ] as const
                    ).map(([shapeId, label]) => (
                      <button
                        key={shapeId}
                        type="button"
                        onClick={() => setMaskShapeType(shapeId)}
                        style={{
                          padding: '6px 8px',
                          borderRadius: 7,
                          border: '1px solid',
                          borderColor: maskShapeType === shapeId ? '#2563eb' : '#27272a',
                          background: maskShapeType === shapeId ? 'rgba(37, 99, 235, 0.2)' : '#09090b',
                          color: maskShapeType === shapeId ? '#f8fafc' : '#94a3b8',
                          fontSize: 11,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {/* Feather & Opacity Sliders */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                      <span style={{ color: '#cbd5e1' }}>Feather (px)</span>
                      <span style={{ color: '#94a3b8', fontFamily: 'monospace' }}>{maskFeather}</span>
                    </div>
                    <input
                      type="range"
                      aria-label="Mask feather"
                      min={0}
                      max={80}
                      step={1}
                      value={maskFeather}
                      onChange={(e) => setMaskFeather(Number(e.target.value))}
                      style={{ accentColor: '#2563eb' }}
                    />
                  </div>

                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                      <span style={{ color: '#cbd5e1' }}>Mask Opacity</span>
                      <span style={{ color: '#94a3b8', fontFamily: 'monospace' }}>{maskOpacity.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      aria-label="Mask opacity"
                      min={0}
                      max={1}
                      step={0.02}
                      value={maskOpacity}
                      onChange={(e) => setMaskOpacity(Number(e.target.value))}
                      style={{ accentColor: '#2563eb' }}
                    />
                  </div>
                </div>
              </>
            )}

            {inspectorTab === 'color' && (
              <>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    Color Grade
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setGrade({ ...DEFAULT_COLOR_GRADE });
                      setLutPresetId('none');
                    }}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      padding: '3px 8px',
                      borderRadius: 6,
                      border: '1px solid #27272a',
                      background: '#09090b',
                      color: '#94a3b8',
                      fontSize: 11,
                      cursor: 'pointer',
                    }}
                  >
                    <RotateCcw size={11} /> Reset
                  </button>
                </div>

                {/* LUT Selector + Upload */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <label htmlFor="cut-v2-lut-select" style={{ fontSize: 12, color: '#cbd5e1' }}>
                      .cube LUT
                    </label>
                    <button
                      type="button"
                      onClick={() => lutInputRef.current?.click()}
                      style={{
                        padding: '3px 8px',
                        borderRadius: 5,
                        border: '1px solid #27272a',
                        background: '#09090b',
                        color: '#93c5fd',
                        fontSize: 11,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      Upload .cube
                    </button>
                  </div>
                  <select
                    id="cut-v2-lut-select"
                    value={lutPresetId}
                    onChange={(e) => setLutPresetId(e.target.value)}
                    style={{
                      padding: '7px 9px',
                      borderRadius: 8,
                      border: '1px solid #27272a',
                      background: '#09090b',
                      color: '#f8fafc',
                      fontSize: 12,
                    }}
                  >
                    {Object.entries(BUILTIN_LUTS).map(([id, item]) => (
                      <option key={id} value={id}>
                        {item.label}
                      </option>
                    ))}
                    {customLut && (
                      <option value="custom">Custom: {customLut.title || 'Uploaded LUT'}</option>
                    )}
                  </select>
                  {lutError && <span style={{ fontSize: 11, color: '#fca5a5' }}>{lutError}</span>}
                </div>

                {/* Sliders */}
                {(
                  [
                    ['Exposure (EV)', grade.exposure, -2, 2, 0.05, (v: number) => setGrade((g) => ({ ...g, exposure: v }))],
                    ['Temperature', grade.temperature, -1, 1, 0.05, (v: number) => setGrade((g) => ({ ...g, temperature: v }))],
                    ['Tint', grade.tint, -1, 1, 0.05, (v: number) => setGrade((g) => ({ ...g, tint: v }))],
                    ['Saturation', grade.saturation, 0, 2, 0.05, (v: number) => setGrade((g) => ({ ...g, saturation: v }))],
                    ['LUT Intensity', grade.lutIntensity, 0, 1, 0.05, (v: number) => setGrade((g) => ({ ...g, lutIntensity: v }))],
                  ] as const
                ).map(([label, value, min, max, step, onChange]) => (
                  <div key={label} style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                      <span style={{ color: '#cbd5e1' }}>{label}</span>
                      <span style={{ color: '#94a3b8', fontFamily: 'monospace' }}>{value.toFixed(2)}</span>
                    </div>
                    <input
                      type="range"
                      min={min}
                      max={max}
                      step={step}
                      value={value}
                      onChange={(e) => onChange(Number(e.target.value))}
                      style={{ accentColor: '#2563eb' }}
                    />
                  </div>
                ))}

                {/* Real-Time Video Denoise (Single-Pass WebGL2 Bilateral / Chroma) */}
                <div
                  data-testid="video-denoise-section"
                  style={{
                    borderTop: '1px solid #27272a',
                    paddingTop: 10,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: 8,
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                    <span style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                      Detail · Video Denoise
                    </span>
                    <label
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        fontSize: 11,
                        color: videoDenoise.chromaOnly ? '#93c5fd' : '#a1a1aa',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        type="checkbox"
                        data-testid="video-denoise-chroma-only"
                        checked={videoDenoise.chromaOnly}
                        onChange={(e) =>
                          runTimelineCommand(
                            new SetVideoDenoiseCommand({
                              strength: videoDenoise.strength,
                              chromaOnly: e.target.checked,
                            })
                          )
                        }
                      />
                      Chroma Only
                    </label>
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                      <span style={{ color: '#cbd5e1' }}>Video Denoise</span>
                      <span
                        className="cutv2-mono"
                        data-testid="video-denoise-value"
                        style={{ color: videoDenoise.strength > 0 ? '#93c5fd' : '#94a3b8' }}
                      >
                        {videoDenoise.strength}
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label="Video Denoise"
                      data-testid="video-denoise-slider"
                      min={0}
                      max={100}
                      step={1}
                      value={videoDenoise.strength}
                      onChange={(e) =>
                        runTimelineCommand(
                          new SetVideoDenoiseCommand({
                            strength: Number(e.target.value),
                            chromaOnly: videoDenoise.chromaOnly,
                          })
                        )
                      }
                      style={{ accentColor: '#2563eb' }}
                    />
                  </div>
                </div>

                <div style={{ borderTop: '1px solid #27272a', paddingTop: 12 }}>
                  <ScopesCanvas scopes={scopes} />
                </div>
              </>
            )}

            {inspectorTab === 'audio' && (
              <>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    ITU-R BS.1770-4 Loudness
                  </span>
                  <button
                    type="button"
                    onClick={handleAutoNormalize}
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                      padding: '4px 8px',
                      borderRadius: 6,
                      border: '1px solid #2563eb',
                      background: 'rgba(37, 99, 235, 0.18)',
                      color: '#93c5fd',
                      fontSize: 11,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    <Sparkles size={11} /> Target -14 LUFS
                  </button>
                </div>

                {/* LUFS Readout Cards */}
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  {[
                    ['Integrated', `${loudness.integratedLufs.toFixed(1)} LUFS`],
                    ['Short-Term', `${loudness.shortTermLufs.toFixed(1)} LUFS`],
                    ['Momentary', `${loudness.momentaryLufs.toFixed(1)} LUFS`],
                    ['Sample Peak', `${loudness.peakDbfs.toFixed(1)} dBFS`],
                  ].map(([label, val]) => (
                    <div
                      key={label}
                      style={{
                        background: '#09090b',
                        border: '1px solid #27272a',
                        borderRadius: 8,
                        padding: '8px 10px',
                      }}
                    >
                      <div style={{ fontSize: 10, color: '#64748b', textTransform: 'uppercase' }}>{label}</div>
                      <div style={{ fontSize: 13, fontWeight: 700, fontFamily: 'monospace', marginTop: 2 }}>
                        {val}
                      </div>
                    </div>
                  ))}
                </div>

                <WaveformCanvas waveform={waveform} playheadFraction={playheadFraction} height={54} />

                {/* Channel Strip Controls */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, borderTop: '1px solid #27272a', paddingTop: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase' }}>
                      Channel Strip
                    </span>
                    <div style={{ display: 'flex', gap: 6 }}>
                      <button
                        type="button"
                        onClick={() => handleReSynthesizePcm(0.65)}
                        style={{
                          padding: '2px 7px',
                          borderRadius: 5,
                          border: '1px solid #27272a',
                          background: '#09090b',
                          color: '#94a3b8',
                          fontSize: 10,
                          cursor: 'pointer',
                        }}
                      >
                        -3 dB Test
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          ensureAudioStripNodes();
                          setAudioStrip((s) => ({ ...s, muted: !s.muted }));
                        }}
                        style={{
                          padding: '2px 8px',
                          borderRadius: 5,
                          border: '1px solid',
                          borderColor: audioStrip.muted ? '#ef4444' : '#27272a',
                          background: audioStrip.muted ? 'rgba(239,68,68,0.18)' : '#09090b',
                          color: audioStrip.muted ? '#fca5a5' : '#cbd5e1',
                          fontSize: 11,
                          fontWeight: 600,
                          cursor: 'pointer',
                        }}
                      >
                        {audioStrip.muted ? 'Muted' : 'Mute'}
                      </button>
                    </div>
                  </div>

                  {/* AI Voice Noise Cancellation ("Clean Voice") */}
                  <div
                    data-testid="clean-voice-section"
                    style={{
                      background: '#09090b',
                      border: '1px solid',
                      borderColor: voiceDenoise.enabled ? 'rgba(37, 99, 235, 0.55)' : '#27272a',
                      borderRadius: 8,
                      padding: '8px 10px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 7,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                      <label
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: 6,
                          fontSize: 12,
                          fontWeight: 600,
                          color: voiceDenoise.enabled ? '#f8fafc' : '#cbd5e1',
                          cursor: 'pointer',
                        }}
                      >
                        <input
                          type="checkbox"
                          data-testid="clean-voice-toggle"
                          checked={voiceDenoise.enabled}
                          onChange={(e) => {
                            ensureAudioStripNodes();
                            runTimelineCommand(
                              new SetVoiceDenoiseCommand({
                                enabled: e.target.checked,
                                strength: voiceDenoise.strength,
                              })
                            );
                          }}
                        />
                        Clean Voice
                      </label>

                      {voiceDenoise.enabled && (
                        <span
                          data-testid="clean-voice-status"
                          style={{
                            fontSize: 10,
                            fontWeight: 600,
                            padding: '1px 6px',
                            borderRadius: 4,
                            border: '1px solid #27272a',
                            background:
                              voiceDenoiseStatus.state === 'ready'
                                ? 'rgba(16, 185, 129, 0.14)'
                                : voiceDenoiseStatus.state === 'loading'
                                  ? 'rgba(37, 99, 235, 0.16)'
                                  : 'rgba(245, 158, 11, 0.14)',
                            color:
                              voiceDenoiseStatus.state === 'ready'
                                ? '#6ee7b7'
                                : voiceDenoiseStatus.state === 'loading'
                                  ? '#93c5fd'
                                  : '#fcd34d',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {voiceDenoiseStatus.state === 'loading'
                            ? `Loading ${voiceDenoiseStatus.progress}%`
                            : voiceDenoiseStatus.engine === 'deepfilternet3'
                              ? 'DeepFilterNet3'
                              : 'Fallback DSP'}
                        </span>
                      )}
                    </div>

                    {voiceDenoise.enabled && voiceDenoiseStatus.state === 'loading' && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                        <span style={{ fontSize: 10.5, color: '#94a3b8' }}>
                          {voiceDenoiseStatus.message}
                        </span>
                        <div style={{ height: 4, borderRadius: 999, background: '#171717', overflow: 'hidden' }}>
                          <div
                            style={{
                              width: `${voiceDenoiseStatus.progress}%`,
                              height: '100%',
                              background: '#2563eb',
                              transition: 'width 120ms linear',
                            }}
                          />
                        </div>
                      </div>
                    )}

                    <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11.5 }}>
                        <span style={{ color: '#a1a1aa' }}>Strength</span>
                        <span
                          className="cutv2-mono"
                          data-testid="clean-voice-strength-value"
                          style={{ color: voiceDenoise.enabled ? '#93c5fd' : '#71717a' }}
                        >
                          {voiceDenoise.strength}%
                        </span>
                      </div>
                      <input
                        type="range"
                        aria-label="Clean Voice Strength"
                        data-testid="clean-voice-strength"
                        min={0}
                        max={100}
                        step={1}
                        value={voiceDenoise.strength}
                        onChange={(e) => {
                          ensureAudioStripNodes();
                          runTimelineCommand(
                            new SetVoiceDenoiseCommand({
                              enabled: voiceDenoise.enabled,
                              strength: Number(e.target.value),
                            })
                          );
                        }}
                        style={{ accentColor: '#2563eb' }}
                      />
                    </div>
                  </div>

                  <div style={{ display: 'flex', gap: 8 }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#cbd5e1', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={audioStrip.highPassEnabled}
                        onChange={(e) => {
                          ensureAudioStripNodes();
                          setAudioStrip((s) => ({ ...s, highPassEnabled: e.target.checked }));
                        }}
                      />
                      HPF ({audioStrip.highPassHz} Hz)
                    </label>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, color: '#cbd5e1', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={audioStrip.compressorEnabled}
                        onChange={(e) => {
                          ensureAudioStripNodes();
                          setAudioStrip((s) => ({ ...s, compressorEnabled: e.target.checked }));
                        }}
                      />
                      Compressor
                    </label>
                  </div>

                  {(
                    [
                      ['Output Gain (dB)', audioStrip.gainDb, -24, 12, 0.5, (v: number) => setAudioStrip((s) => ({ ...s, gainDb: v }))],
                      ['Low EQ (dB)', audioStrip.eqLowGainDb, -12, 12, 0.5, (v: number) => setAudioStrip((s) => ({ ...s, eqLowGainDb: v }))],
                      ['Mid EQ (dB)', audioStrip.eqMidGainDb, -12, 12, 0.5, (v: number) => setAudioStrip((s) => ({ ...s, eqMidGainDb: v }))],
                      ['High EQ (dB)', audioStrip.eqHighGainDb, -12, 12, 0.5, (v: number) => setAudioStrip((s) => ({ ...s, eqHighGainDb: v }))],
                      ['Stereo Pan', audioStrip.pan, -1, 1, 0.05, (v: number) => setAudioStrip((s) => ({ ...s, pan: v }))],
                    ] as const
                  ).map(([label, value, min, max, step, onChange]) => (
                    <div key={label} style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12 }}>
                        <span style={{ color: '#cbd5e1' }}>{label}</span>
                        <span style={{ color: '#94a3b8', fontFamily: 'monospace' }}>{value.toFixed(1)}</span>
                      </div>
                      <input
                        type="range"
                        min={min}
                        max={max}
                        step={step}
                        value={value}
                        onChange={(e) => {
                          ensureAudioStripNodes();
                          onChange(Number(e.target.value));
                        }}
                        style={{ accentColor: '#2563eb' }}
                      />
                    </div>
                  ))}
                </div>
              </>
            )}

            {inspectorTab === 'graphics' && (
              <>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                  <span style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                    Title Overlay
                  </span>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: 11, color: '#cbd5e1', cursor: 'pointer' }}>
                    <input
                      type="checkbox"
                      data-testid="title-show-toggle"
                      checked={titleEnabled}
                      onChange={(e) =>
                        handleCommitTitleOverlay({ enabled: e.target.checked }, 'Toggle Title Visibility')
                      }
                    />
                    Show
                  </label>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                  {(Object.keys(TITLE_PRESETS) as TitlePresetId[]).map((id) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => {
                        handleCommitTitleOverlay(
                          { preset: id, enabled: true },
                          `Set Title Preset ${id}`
                        );
                      }}
                      style={{
                        padding: '7px 8px',
                        borderRadius: 7,
                        border: '1px solid',
                        borderColor: titlePreset === id ? '#2563eb' : '#27272a',
                        background: titlePreset === id ? 'rgba(37, 99, 235, 0.18)' : '#09090b',
                        color: titlePreset === id ? '#f8fafc' : '#94a3b8',
                        fontSize: 11,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      {TITLE_PRESETS[id].label}
                    </button>
                  ))}
                </div>

                <input
                  ref={titleInputRef}
                  type="text"
                  data-testid="graphics-title-input"
                  aria-label="Title text"
                  placeholder="Enter title headline..."
                  value={titleText}
                  onChange={(e) => setTitleTextDraft(e.target.value)}
                  onBlur={() => {
                    if (titleTextDraft !== null && titleTextDraft !== committedTitle.text) {
                      handleCommitTitleOverlay(
                        { text: titleTextDraft, enabled: titleTextDraft.trim().length > 0 ? true : titleEnabled },
                        'Edit Title Text'
                      );
                    }
                    setTitleTextDraft(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      (e.currentTarget as HTMLInputElement).blur();
                    }
                  }}
                  style={{
                    padding: '7px 10px',
                    borderRadius: 8,
                    border: '1px solid #27272a',
                    background: '#09090b',
                    color: '#f8fafc',
                    fontSize: 12,
                  }}
                />
                <input
                  type="text"
                  data-testid="graphics-subtitle-input"
                  aria-label="Subtitle text"
                  placeholder="Enter subtitle..."
                  value={titleSubtitle}
                  onChange={(e) => setTitleSubtitleDraft(e.target.value)}
                  onBlur={() => {
                    if (titleSubtitleDraft !== null && titleSubtitleDraft !== committedTitle.subtitle) {
                      handleCommitTitleOverlay({ subtitle: titleSubtitleDraft }, 'Edit Subtitle Text');
                    }
                    setTitleSubtitleDraft(null);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      (e.currentTarget as HTMLInputElement).blur();
                    }
                  }}
                  style={{
                    padding: '7px 10px',
                    borderRadius: 8,
                    border: '1px solid #27272a',
                    background: '#09090b',
                    color: '#cbd5e1',
                    fontSize: 12,
                  }}
                />
                <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 10, color: '#71717a' }}>
                  <span>Pos: {Math.round(activeTitleX * 100)}%, {Math.round(activeTitleY * 100)}%</span>
                  <span>Scale: {activeTitleScale.toFixed(2)}x</span>
                </div>

                <div style={{ borderTop: '1px solid #27272a', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 11, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', cursor: 'pointer' }}>
                      <input
                        type="checkbox"
                        checked={captionsEnabled}
                        onChange={(e) => setCaptionsEnabled(e.target.checked)}
                      />
                      Captions (SRT / VTT)
                    </label>
                    <button
                      type="button"
                      disabled={autoCaptionRunning}
                      onClick={() => {
                        setCaptionsEnabled(true);
                        void handleAutoCaptions();
                      }}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 5,
                        padding: '4px 9px',
                        borderRadius: 6,
                        border: '1px solid #2563eb',
                        background: autoCaptionRunning ? 'rgba(37, 99, 235, 0.28)' : '#2563eb',
                        color: '#ffffff',
                        fontSize: 11,
                        fontWeight: 600,
                        cursor: autoCaptionRunning ? 'wait' : 'pointer',
                      }}
                    >
                      <Sparkles size={12} />
                      {autoCaptionRunning ? 'Working…' : 'Auto-Captions'}
                    </button>
                  </div>

                  {autoCaptionProgress && (
                    <div
                      style={{
                        background: '#09090b',
                        border: '1px solid #27272a',
                        borderRadius: 7,
                        padding: '7px 9px',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: 5,
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11, color: '#cbd5e1' }}>
                        <span>{autoCaptionProgress.message}</span>
                        <span style={{ fontFamily: 'monospace', color: '#93c5fd' }}>
                          {autoCaptionProgress.percent}%
                        </span>
                      </div>
                      <div style={{ height: 5, borderRadius: 999, background: '#18181f', overflow: 'hidden' }}>
                        <div
                          style={{
                            width: `${autoCaptionProgress.percent}%`,
                            height: '100%',
                            background: '#2563eb',
                            transition: 'width 120ms linear',
                          }}
                        />
                      </div>
                    </div>
                  )}

                  {autoCaptionNotice && (
                    <div style={{ fontSize: 11, color: '#fcd34d', lineHeight: 1.4 }}>
                      {autoCaptionNotice}
                    </div>
                  )}
                  {autoCaptionError && (
                    <div style={{ fontSize: 11, color: '#fca5a5', lineHeight: 1.4 }}>
                      {autoCaptionError}
                    </div>
                  )}

                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      onClick={() => setCaptionsText(formatSrt(captionCues))}
                      style={{
                        flex: 1,
                        padding: '4px 7px',
                        borderRadius: 5,
                        border: '1px solid #27272a',
                        background: '#09090b',
                        color: '#94a3b8',
                        fontSize: 10,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      Format SRT
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadCaptions('srt')}
                      style={{
                        flex: 1,
                        padding: '4px 7px',
                        borderRadius: 5,
                        border: '1px solid #27272a',
                        background: '#09090b',
                        color: '#cbd5e1',
                        fontSize: 10,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      Export .srt
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDownloadCaptions('vtt')}
                      style={{
                        flex: 1,
                        padding: '4px 7px',
                        borderRadius: 5,
                        border: '1px solid #27272a',
                        background: '#09090b',
                        color: '#cbd5e1',
                        fontSize: 10,
                        fontWeight: 600,
                        cursor: 'pointer',
                      }}
                    >
                      Export .vtt
                    </button>
                  </div>

                  <textarea
                    aria-label="Captions SRT or VTT"
                    value={captionsText}
                    onChange={(e) => setCaptionsText(e.target.value)}
                    rows={8}
                    style={{
                      width: '100%',
                      boxSizing: 'border-box',
                      padding: 8,
                      borderRadius: 8,
                      border: '1px solid #27272a',
                      background: '#09090b',
                      color: '#cbd5e1',
                      fontFamily: '"JetBrains Mono", monospace',
                      fontSize: 11,
                      resize: 'vertical',
                    }}
                  />
                </div>
              </>
            )}
          </div>
        </aside>
      </main>

      {/* Export Dialog */}
      <ExportDialog
        open={exportOpen}
        onClose={() => setExportOpen(false)}
        project={{
          title: mediaName.replace(/\.[^.]+$/, ''),
          durationMs,
          inPointMs,
          outPointMs,
          captions: captionCues,
          videoDenoise,
          voiceDenoise: {
            ...voiceDenoise,
            engine: voiceDenoiseStatus.engine,
          },
        }}
      />
    </div>
  );
}

export default CutV2Page;
