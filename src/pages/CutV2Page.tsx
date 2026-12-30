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
  Upload,
  Sparkles,
  Sliders,
  Volume2,
  Type,
  RotateCcw,
  Layers,
  Undo2,
  Redo2,
  Trash2,
} from 'lucide-react';
import type {
  EffectLayerConfig,
  EffectLayerPreset,
  Keyframe,
  TimelineState,
  TrackId,
  Transform,
} from '../cut-v2/core/schema.ts';
import {
  AddEffectLayerCommand,
  CommandStack,
  MoveClipCommand,
  RemoveClipCommand,
  RemoveEffectLayerCommand,
  ReorderTrackCommand,
  SplitClipCommand,
  TrimClipCommand,
  UpdateEffectLayerCommand,
  createDefaultTimelineState,
} from '../cut-v2/core/commands.ts';
import type { TimelineCommand } from '../cut-v2/core/commands.ts';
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
import { createWebGLRenderer } from '../cut-v2/compositor/webglRenderer.ts';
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
import { ScopesCanvas } from '../cut-v2/ui/ScopesCanvas.tsx';
import { WaveformCanvas } from '../cut-v2/ui/WaveformCanvas.tsx';
import { ExportDialog } from '../cut-v2/ui/ExportDialog.tsx';
import { LeftToolRail } from '../cut-v2/ui/LeftToolRail.tsx';
import type { LeftRailTab, ProjectSettings } from '../cut-v2/ui/LeftToolRail.tsx';
import { TimelineDock } from '../cut-v2/ui/TimelineDock.tsx';

type InspectorTab = 'color' | 'vfx' | 'audio' | 'graphics';
type MaskShapeType = MaskShape['type'];

const DEMO_DURATION_MS = 10_000;
const PREVIEW_W = 480;
const PREVIEW_H = 270;

const BUILTIN_LUTS: Record<string, { label: string; cube: string | null }> = {
  none: { label: 'None (Bypass)', cube: null },
  tealOrange: {
    label: 'Teal & Orange',
    cube: [
      'TITLE "Teal & Orange"',
      'LUT_3D_SIZE 2',
      '0.00 0.04 0.08',
      '0.98 0.44 0.14',
      '0.04 0.88 0.84',
      '1.00 0.96 0.82',
      '0.06 0.24 0.88',
      '0.92 0.48 0.72',
      '0.18 0.92 0.98',
      '1.00 0.99 0.95',
    ].join('\n'),
  },
  warmFilm: {
    label: 'Warm Film',
    cube: [
      'TITLE "Warm Film"',
      'LUT_1D_SIZE 3',
      '0.02 0.01 0.00',
      '0.56 0.50 0.43',
      '1.00 0.96 0.89',
    ].join('\n'),
  },
  monoPunch: {
    label: 'Punchy B&W',
    cube: [
      'TITLE "Punchy B&W"',
      'LUT_3D_SIZE 2',
      '0.00 0.00 0.00',
      '0.24 0.24 0.24',
      '0.74 0.74 0.74',
      '0.95 0.95 0.95',
      '0.08 0.08 0.08',
      '0.32 0.32 0.32',
      '0.82 0.82 0.82',
      '1.00 1.00 1.00',
    ].join('\n'),
  },
};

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

function drawProceduralDemoFrame(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  timeMs: number
): void {
  const t = timeMs / 1000;
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, '#0f172a');
  grad.addColorStop(0.52, '#1e3a5f');
  grad.addColorStop(1, '#312e81');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  // Subtle moving studio light orbs
  const orbX = w * (0.28 + 0.22 * Math.sin(t * 0.9));
  const orbY = h * (0.36 + 0.12 * Math.cos(t * 1.1));
  const radial = ctx.createRadialGradient(orbX, orbY, 8, orbX, orbY, w * 0.36);
  radial.addColorStop(0, 'rgba(56, 189, 248, 0.75)');
  radial.addColorStop(0.5, 'rgba(37, 99, 235, 0.25)');
  radial.addColorStop(1, 'rgba(15, 23, 42, 0)');
  ctx.fillStyle = radial;
  ctx.fillRect(0, 0, w, h);

  const warmX = w * (0.72 + 0.15 * Math.cos(t * 0.7));
  const warmY = h * (0.64 + 0.12 * Math.sin(t * 0.8));
  const warm = ctx.createRadialGradient(warmX, warmY, 8, warmX, warmY, w * 0.32);
  warm.addColorStop(0, 'rgba(251, 146, 60, 0.72)');
  warm.addColorStop(0.55, 'rgba(244, 63, 94, 0.22)');
  warm.addColorStop(1, 'rgba(15, 23, 42, 0)');
  ctx.fillStyle = warm;
  ctx.fillRect(0, 0, w, h);

  // SMPTE-inspired color reference strip along bottom edge for scopes
  const swatches = ['#f8fafc', '#facc15', '#38bdf8', '#4ade80', '#e879f9', '#f87171', '#2563eb'];
  const swW = w / swatches.length;
  for (let i = 0; i < swatches.length; i++) {
    ctx.fillStyle = swatches[i];
    ctx.fillRect(i * swW, h - 18, swW + 1, 18);
  }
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
  const commandStackRef = useRef<CommandStack>(new CommandStack());
  const playheadMsRef = useRef(1200);

  const [rendererBackend, setRendererBackend] = useState<'webgl2' | 'canvas2d'>('canvas2d');
  const [autoCaptionRunning, setAutoCaptionRunning] = useState(false);
  const [autoCaptionProgress, setAutoCaptionProgress] = useState<WhisperProgressEvent | null>(null);
  const [autoCaptionNotice, setAutoCaptionNotice] = useState<string | null>(null);
  const [autoCaptionError, setAutoCaptionError] = useState<string | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('color');
  const [leftRailTab, setLeftRailTab] = useState<LeftRailTab>('media');
  const [leftRailCollapsed, setLeftRailCollapsed] = useState(false);
  const [timelineHeight, setTimelineHeight] = useState(236);
  const [projectSettings, setProjectSettings] = useState<ProjectSettings>({
    resolution: '1920x1080',
    fps: 30,
    aspectRatio: '16:9',
  });
  const [timelineState, setTimelineState] = useState<TimelineState>(() =>
    createDefaultTimelineState(DEMO_DURATION_MS)
  );
  const [selectedClip, setSelectedClip] = useState<{ trackId: TrackId; clipId: string } | null>(
    null
  );
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  // Media & playback state
  const [mediaKind, setMediaKind] = useState<'demo' | 'video' | 'image'>('demo');
  const [mediaName, setMediaName] = useState('Studio Demo Clip');
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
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

  // Transform keyframes wired to compositor/keyframes.ts
  const [scaleKeyframes, setScaleKeyframes] = useState<Keyframe<number>[]>([
    { timeMs: 0, value: 0.96, easing: 'easeInOut' },
    { timeMs: 4500, value: 1.06, easing: 'bezier', bezier: [0.42, 0, 0.58, 1] },
    { timeMs: 10000, value: 1.0, easing: 'easeOut' },
  ]);
  const [rotationKeyframes] = useState<Keyframe<number>[]>([
    { timeMs: 0, value: -1.5, easing: 'easeInOut' },
    { timeMs: 5000, value: 1.5, easing: 'easeInOut' },
    { timeMs: 10000, value: 0, easing: 'linear' },
  ]);

  // Color grade & LUT state
  const [grade, setGrade] = useState<ColorGrade>({ ...DEFAULT_COLOR_GRADE });
  const [lutPresetId, setLutPresetId] = useState<string>('none');
  const [customLut, setCustomLut] = useState<ParsedLut | null>(null);
  const [lutError, setLutError] = useState<string | null>(null);
  const [scopes, setScopes] = useState<VideoScopesResult | null>(null);

  // VFX state (chromaKey.ts + masks.ts — disabled by default for fast-path playback)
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

  // Audio strip & PCM analysis state
  const [audioStrip, setAudioStrip] = useState<AudioStrip>({ ...DEFAULT_AUDIO_STRIP });
  const [audioPcm, setAudioPcm] = useState<Float32Array>(() => createDemoAudioPcm(10, 48_000));

  // Graphics: Title overlay & Captions
  const [titlePreset, setTitlePreset] = useState<TitlePresetId>('lowerThird');
  const [titleText, setTitleText] = useState('Gleedwave Cut v2');
  const [titleSubtitle, setTitleSubtitle] = useState('WebCodecs · Color Scopes · LUFS');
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

  const transformSpec = useMemo<Transform>(
    () => ({
      x: 0,
      y: 0,
      scaleX: 1,
      scaleY: 1,
      rotation: 0,
      opacity: 1,
      keyframes: {
        scaleX: scaleKeyframes,
        scaleY: scaleKeyframes,
        rotation: rotationKeyframes,
      },
    }),
    [scaleKeyframes, rotationKeyframes]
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

  const waveform = useMemo(
    () => extractWaveformPeaks(audioPcm, { bucketCount: 180 }),
    [audioPcm]
  );

  const loudness = useMemo(() => measureLoudness(audioPcm, 48_000), [audioPcm]);

  // Sync Web Audio channel strip whenever parameters change (created lazily on demand)
  const ensureAudioStripNodes = useCallback(() => {
    if (stripNodesRef.current) return stripNodesRef.current;
    if (typeof window === 'undefined' || typeof window.AudioContext !== 'function') return null;
    const ctx = new window.AudioContext();
    const nodes = createChannelStrip(ctx, audioStrip);
    nodes.output.connect(ctx.destination);
    audioCtxRef.current = ctx;
    stripNodesRef.current = nodes;
    return nodes;
  }, [audioStrip]);

  useEffect(() => {
    if (stripNodesRef.current) {
      updateAudioStrip(stripNodesRef.current, audioStrip);
    }
  }, [audioStrip]);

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
      if (mediaUrl) {
        URL.revokeObjectURL(mediaUrl);
      }
    };
  }, [mediaUrl]);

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

  const runTimelineCommand = useCallback(
    (command: TimelineCommand) => {
      setTimelineState((prev) => commandStackRef.current.execute(prev, command));
      syncHistoryFlags();
    },
    [syncHistoryFlags]
  );

  // Command stack operations (matched by actual trackId + clipId, never hardcoded to V1)
  const handleDeleteSelectedClip = useCallback(() => {
    if (!selectedClip) return;
    const { trackId, clipId } = selectedClip;
    const track = timelineState.tracks.find((t) => t.id === trackId);
    if (track?.kind === 'fx') {
      runTimelineCommand(new RemoveEffectLayerCommand(trackId, clipId));
    } else {
      runTimelineCommand(new RemoveClipCommand(trackId, clipId));
    }
    setSelectedClip(null);
  }, [selectedClip, timelineState.tracks, runTimelineCommand]);

  const handleSplitSelectedClip = useCallback(() => {
    if (!selectedClip) return;
    const { trackId, clipId } = selectedClip;
    const rightClipId = `${clipId}-r-${Date.now().toString(36)}`;
    runTimelineCommand(new SplitClipCommand(trackId, clipId, playheadMs, rightClipId));
  }, [selectedClip, playheadMs, runTimelineCommand]);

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

  const handleAddEffectLayer = useCallback(
    (preset: EffectLayerPreset = 'colorGrade') => {
      const fxId = `fx-${Date.now().toString(36)}`;
      const start = Math.max(0, Math.min(durationMs - 1000, Math.round(playheadMsRef.current)));
      const dur = Math.min(Math.max(2500, Math.round(durationMs * 0.45)), Math.max(1000, durationMs - start));
      const clip = {
        id: fxId,
        trackId: 'FX1' as const,
        name: EFFECT_LAYER_PRESET_LABELS[preset],
        startMs: start,
        durationMs: dur,
        effect: createDefaultEffectConfig(preset),
      };
      runTimelineCommand(new AddEffectLayerCommand(clip, 'FX1'));
      setSelectedClip({ trackId: 'FX1', clipId: fxId });
      setInspectorTab('color');
    },
    [durationMs, runTimelineCommand]
  );

  const handleDeleteEffectLayer = useCallback(
    (trackId: TrackId, clipId: string) => {
      runTimelineCommand(new RemoveEffectLayerCommand(trackId, clipId));
      setSelectedClip((prev) =>
        prev && prev.trackId === trackId && prev.clipId === clipId ? null : prev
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
    if (selection.trackId === 'V2') setInspectorTab('vfx');
    else if (selection.trackId === 'A1' || selection.trackId === 'A2') setInspectorTab('audio');
  }, []);

  const handleUndo = useCallback(() => {
    if (!commandStackRef.current.canUndo()) return;
    setTimelineState((prev) => commandStackRef.current.undo(prev));
    setSelectedClip(null);
    syncHistoryFlags();
  }, [syncHistoryFlags]);

  const handleRedo = useCallback(() => {
    if (!commandStackRef.current.canRedo()) return;
    setTimelineState((prev) => commandStackRef.current.redo(prev));
    setSelectedClip(null);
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
        if (selectedClip) {
          e.preventDefault();
          handleDeleteSelectedClip();
        }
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
  }, [toggleFullscreen, isFullscreen, selectedClip, handleDeleteSelectedClip, handleUndo, handleRedo]);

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

    // Stage active clip + keyframed transform onto a reusable 2D canvas
    let srcCanvas = offscreenCanvasRef.current;
    if (!srcCanvas) {
      srcCanvas = document.createElement('canvas');
      srcCanvas.width = PREVIEW_W;
      srcCanvas.height = PREVIEW_H;
      offscreenCanvasRef.current = srcCanvas;
    }
    const srcCtx = srcCanvas.getContext('2d', { willReadFrequently: true });
    if (!srcCtx) return;

    srcCtx.save();
    srcCtx.clearRect(0, 0, PREVIEW_W, PREVIEW_H);
    if (evaluatedFx.blurPx > 0) {
      srcCtx.filter = `blur(${evaluatedFx.blurPx}px)`;
    } else {
      srcCtx.filter = 'none';
    }
    srcCtx.translate(PREVIEW_W / 2 + evaluatedTransform.x, PREVIEW_H / 2 + evaluatedTransform.y);
    srcCtx.rotate((evaluatedTransform.rotation * Math.PI) / 180);
    srcCtx.scale(evaluatedTransform.scaleX, evaluatedTransform.scaleY);
    srcCtx.globalAlpha = evaluatedTransform.opacity;
    srcCtx.translate(-PREVIEW_W / 2, -PREVIEW_H / 2);

    if (mediaKind === 'video' && videoRef.current && videoRef.current.readyState >= 2) {
      srcCtx.drawImage(videoRef.current, 0, 0, PREVIEW_W, PREVIEW_H);
    } else if (mediaKind === 'image' && imageRef.current && imageRef.current.complete) {
      srcCtx.drawImage(imageRef.current, 0, 0, PREVIEW_W, PREVIEW_H);
    } else {
      drawProceduralDemoFrame(srcCtx, PREVIEW_W, PREVIEW_H, playheadMs);
    }
    srcCtx.restore();

    // Non-destructive FX Layer Vignette pass (works on both WebGL2 and Canvas2D fallback)
    if (evaluatedFx.vignette > 0) {
      srcCtx.save();
      const cx = PREVIEW_W * 0.5;
      const cy = PREVIEW_H * 0.5;
      const rInner = Math.min(PREVIEW_W, PREVIEW_H) * 0.28;
      const rOuter = Math.hypot(cx, cy);
      const vig = srcCtx.createRadialGradient(cx, cy, rInner, cx, cy, rOuter);
      vig.addColorStop(0, 'rgba(0, 0, 0, 0)');
      vig.addColorStop(1, `rgba(0, 0, 0, ${(evaluatedFx.vignette * 0.82).toFixed(3)})`);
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

    // Single-pass GPU render: Chroma Key -> SDF Mask -> Exposure -> WB/Tint -> LGG -> Saturation -> 3D LUT
    renderer.render(srcCanvas, {
      grade: effectiveGrade,
      chromaKey: effectiveChromaKey,
      mask: maskEnabled && !isPolygonMask ? maskParams : null,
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
    evaluatedTransform,
    evaluatedFx,
    effectiveGrade,
    effectiveChromaKey,
    maskEnabled,
    maskShapeType,
    maskParams,
    rendererBackend,
  ]);

  // Scrubbing video element when paused
  const handleScrub = useCallback(
    (ms: number) => {
      const clamped = Math.max(0, Math.min(durationMs, ms));
      setPlayheadMs(clamped);
      if (mediaKind === 'video' && videoRef.current) {
        videoRef.current.currentTime = clamped / 1000;
      }
    },
    [durationMs, mediaKind]
  );

  const handleLoadMedia = (file: File) => {
    if (mediaUrl) URL.revokeObjectURL(mediaUrl);
    const url = URL.createObjectURL(file);
    setMediaUrl(url);
    setMediaName(file.name);
    setPlayheadMs(0);
    setIsPlaying(false);

    if (file.type.startsWith('video/')) {
      setMediaKind('video');
    } else if (file.type.startsWith('image/')) {
      setMediaKind('image');
      setDurationMs(DEMO_DURATION_MS);
      setInPointMs(0);
      setOutPointMs(DEMO_DURATION_MS);
      const img = new Image();
      img.src = url;
      img.onload = () => {
        imageRef.current = img;
        setPlayheadMs((p) => (p === 0 ? 1 : 0));
      };
    }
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
      if (mediaKind === 'video' && mediaUrl) {
        try {
          pcm16k = await extractMono16kPcmFromUrl(mediaUrl);
        } catch {
          // Fallback to demo PCM if uploaded video has no audio track
          pcm16k = resampleMonoPcm(audioPcm, 48_000);
        }
      } else {
        pcm16k = resampleMonoPcm(audioPcm, 48_000);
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
        minHeight: '100vh',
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
        }
        .cutv2-header {
          height: 44px;
          min-height: 44px;
          padding: 0 12px;
          background: #111113;
          border-bottom: 1px solid #27272a;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          flex-shrink: 0;
        }
        .cutv2-main {
          flex: 1;
          display: grid;
          grid-template-columns: auto minmax(0, 1fr) 332px;
          min-height: 0;
          background: #09090b;
        }
        .cutv2-rail-shell {
          display: flex;
          flex-shrink: 0;
          background: #111113;
          border-right: 1px solid #27272a;
          min-height: 0;
        }
        .cutv2-icon-rail {
          width: 56px;
          min-width: 56px;
          flex-shrink: 0;
          background: #111113;
          border-right: 1px solid #27272a;
          display: flex;
          flex-direction: column;
          align-items: center;
          padding: 8px 4px;
          gap: 4px;
          box-sizing: border-box;
        }
        .cutv2-rail-btn {
          width: 46px;
          min-height: 44px;
          padding: 5px 2px;
          border-radius: 6px;
          border: 1px solid transparent;
          background: transparent;
          color: #a1a1aa;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          gap: 3px;
          cursor: pointer;
          transition: background 120ms ease, border-color 120ms ease, color 120ms ease;
        }
        .cutv2-rail-btn:hover {
          background: #171717;
          color: #f4f4f5;
        }
        .cutv2-rail-btn.active {
          background: #171717;
          border-color: #27272a;
          color: #fafafa;
          box-shadow: inset 2px 0 0 #2563eb;
        }
        .cutv2-rail-btn-label {
          font-size: 9.5px;
          font-weight: 500;
          line-height: 1;
          white-space: nowrap;
        }
        .cutv2-rail-panel {
          width: 224px;
          min-width: 224px;
          flex-shrink: 0;
          background: #111113;
          display: flex;
          flex-direction: column;
          min-height: 0;
          overflow: hidden;
        }
        .cutv2-rail-panel-header {
          height: 34px;
          padding: 0 10px;
          border-bottom: 1px solid #27272a;
          display: flex;
          align-items: center;
          justify-content: space-between;
          flex-shrink: 0;
        }
        .cutv2-rail-panel-title {
          font-size: 11px;
          font-weight: 600;
          color: #e4e4e7;
          letter-spacing: 0.02em;
        }
        .cutv2-rail-panel-body {
          padding: 10px;
          display: flex;
          flex-direction: column;
          gap: 8px;
          overflow-y: auto;
          flex: 1;
          min-height: 0;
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
          flex: 1;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 12px 16px 8px;
          min-height: 220px;
          background: #09090b;
        }
        .cutv2-transport {
          display: grid;
          grid-template-columns: minmax(0, 1fr) auto minmax(0, 1fr);
          align-items: center;
          gap: 10px;
          padding: 6px 14px 8px;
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
          .cutv2-main {
            grid-template-columns: auto minmax(0, 1fr);
          }
          .cutv2-rail-panel {
            width: 196px;
            min-width: 196px;
          }
          .cutv2-inspector {
            grid-column: 1 / -1;
            border-left: none;
            border-top: 1px solid #27272a;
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
            flex-wrap: wrap;
          }
        }
      `}</style>

      {/* Hidden media elements & file inputs */}
      {mediaKind === 'video' && mediaUrl && (
        <video
          ref={videoRef}
          src={mediaUrl}
          muted={audioStrip.muted}
          playsInline
          style={{ display: 'none' }}
          onLoadedMetadata={(e) => {
            const vid = e.currentTarget;
            if (Number.isFinite(vid.duration) && vid.duration > 0) {
              const dur = Math.round(vid.duration * 1000);
              setDurationMs(dur);
              setInPointMs(0);
              setOutPointMs(dur);
            }
          }}
        />
      )}
      <input
        ref={fileInputRef}
        type="file"
        accept="video/*,image/*"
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

      {/* Compact 44px Top Header Bar (matching /photo shell) */}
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
              maxWidth: 160,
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

        <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexShrink: 0 }}>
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

      {/* Main 3-Pane Workspace: Collapsible Left Rail | Center Preview + Timeline | Unified Right Inspector */}
      <main className="cutv2-main">
        <LeftToolRail
          activeTab={leftRailTab}
          collapsed={leftRailCollapsed}
          onSelectTab={(tab) => {
            setLeftRailTab(tab);
            setLeftRailCollapsed(false);
          }}
          onToggleCollapse={() => setLeftRailCollapsed((c) => !c)}
          mediaName={mediaName}
          timelineState={timelineState}
          selectedClip={selectedClip}
          onSelectClip={(trackId, clipId) => handleSelectClip({ trackId, clipId })}
          onLoadMedia={() => fileInputRef.current?.click()}
          onAddEffectLayer={(preset) => handleAddEffectLayer(preset)}
          lutPresetId={lutPresetId}
          onSelectLutPreset={(id) => setLutPresetId(id)}
          builtinLuts={BUILTIN_LUTS}
          onUploadLut={() => lutInputRef.current?.click()}
          titlePreset={titlePreset}
          onSelectTitlePreset={setTitlePreset}
          titleText={titleText}
          onChangeTitleText={setTitleText}
          captionCueCount={captionCues.length}
          autoCaptionRunning={autoCaptionRunning}
          onRunAutoCaptions={() => void handleAutoCaptions()}
          onOpenGraphicsInspector={() => setInspectorTab('graphics')}
          loudnessLufs={loudness.integratedLufs}
          audioMuted={audioStrip.muted}
          onToggleAudioMute={() => {
            ensureAudioStripNodes();
            setAudioStrip((s) => ({ ...s, muted: !s.muted }));
          }}
          onAutoNormalizeAudio={handleAutoNormalize}
          onOpenAudioInspector={() => setInspectorTab('audio')}
          settings={projectSettings}
          onChangeSettings={(patch) => setProjectSettings((prev) => ({ ...prev, ...patch }))}
        />

        {/* Center: Hero Preview Monitor + Centered Transport + Interactive Resizable Timeline */}
        <div className="cutv2-left">
          {/* Preview Monitor Section */}
          <section className="cutv2-preview-area">
            {/* Subtle top monitor utility strip */}
            <div
              style={{
                height: 32,
                padding: '0 14px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                borderBottom: '1px solid #27272a',
                background: '#09090b',
                flexShrink: 0,
              }}
            >
              <span className="cutv2-mono" style={{ fontSize: 11, color: '#71717a' }}>
                {projectSettings.resolution} · {projectSettings.fps}fps · Scale{' '}
                {evaluatedTransform.scaleX.toFixed(2)}x · Rot {evaluatedTransform.rotation.toFixed(1)}°
                {evaluatedFx.hasActiveFx ? ' · FX Active' : ''}
              </span>
              <button
                type="button"
                className="cutv2-icon-btn"
                onClick={() => fileInputRef.current?.click()}
                style={{ height: 22, padding: '0 8px', fontSize: 11, gap: 5 }}
              >
                <Upload size={11} /> Load Media
              </button>
            </div>

            {/* Hero 16:9 Canvas Stage */}
            <div className="cutv2-stage-wrap">
              <div
                style={{
                  position: 'relative',
                  width: '100%',
                  maxWidth: 920,
                  aspectRatio: '16 / 9',
                  background:
                    chromaKey.enabled || maskEnabled
                      ? 'repeating-conic-gradient(#18181b 0% 25%, #09090b 0% 50%) 50% / 18px 18px'
                      : '#000000',
                  borderRadius: 4,
                  border: '1px solid #27272a',
                  overflow: 'hidden',
                }}
              >
                <canvas
                  ref={canvasRef}
                  width={PREVIEW_W}
                  height={PREVIEW_H}
                  style={{
                    width: '100%',
                    height: '100%',
                    display: 'block',
                    objectFit: previewFit === 'fit' ? 'contain' : 'cover',
                  }}
                />

                {/* Title Overlay (titleTemplates.ts) */}
                {titleAnim.visible && (
                  <div
                    style={{
                      position: 'absolute',
                      left: `${titleOverlay.x * 100}%`,
                      top: `${titleOverlay.y * 100}%`,
                      transform: `translate(${titleOverlay.style.align === 'center' ? '-50%' : '0%'}, -50%) translate(${titleAnim.offsetX}px, ${titleAnim.offsetY}px) scale(${titleAnim.scale})`,
                      opacity: titleAnim.opacity,
                      background: titleOverlay.style.backgroundColor,
                      color: titleOverlay.style.color,
                      borderRadius: titleOverlay.style.borderRadiusPx,
                      padding: `${Math.round(titleOverlay.style.paddingY * 0.65)}px ${Math.round(titleOverlay.style.paddingX * 0.75)}px`,
                      borderLeft: titleOverlay.style.accentColor
                        ? `3px solid ${titleOverlay.style.accentColor}`
                        : undefined,
                      textAlign: titleOverlay.style.align,
                      pointerEvents: 'none',
                      maxWidth: '82%',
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
                      {titleOverlay.text}
                    </div>
                    {titleOverlay.subtitle && titlePreset === 'lowerThird' && (
                      <div style={{ fontSize: 11, color: '#d4d4d8', marginTop: 2 }}>
                        {titleOverlay.subtitle}
                      </div>
                    )}
                  </div>
                )}

                {/* Active Caption Overlay (captions.ts) */}
                {activeCue && (
                  <div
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

          {/* Interactive Multi-Track Resizable Timeline (FX1 / V2 / V1 / A1 / A2) */}
          <TimelineDock
            timelineState={timelineState}
            durationMs={durationMs}
            playheadMs={playheadMs}
            fps={projectSettings.fps}
            mediaName={mediaName}
            selectedClip={selectedClip}
            snapEnabled={snapEnabled}
            timelineZoom={timelineZoom}
            timelineHeight={timelineHeight}
            waveform={waveform}
            scaleKeyframes={scaleKeyframes}
            onChangeTimelineHeight={setTimelineHeight}
            onToggleSnap={() => setSnapEnabled((s) => !s)}
            onChangeZoom={setTimelineZoom}
            onSelectClip={handleSelectClip}
            onScrub={handleScrub}
            onSplitSelected={handleSplitSelectedClip}
            onDeleteSelected={handleDeleteSelectedClip}
            onAddKeyframe={handleAddScaleKeyframe}
            onAddEffectLayer={() => handleAddEffectLayer('colorGrade')}
            onDeleteEffectLayer={handleDeleteEffectLayer}
            onMoveClip={handleMoveClip}
            onTrimClip={handleTrimClip}
            onReorderTrack={handleReorderTrack}
          />
        </div>

        {/* Unified Right Inspector (Color | VFX | Audio | Graphics) */}
        <aside className="cutv2-inspector">
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(4, 1fr)',
              borderBottom: '1px solid #27272a',
              background: '#111113',
              flexShrink: 0,
            }}
          >
            {(
              [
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
                  onClick={() => setInspectorTab(id)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 5,
                    height: 36,
                    padding: '0 6px',
                    background: 'transparent',
                    border: 'none',
                    borderBottom: active ? '2px solid #2563eb' : '2px solid transparent',
                    color: active ? '#fafafa' : '#71717a',
                    fontSize: 11.5,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <Icon size={12} /> {label}
                </button>
              );
            })}
          </div>

          <div style={{ padding: 12, display: 'flex', flexDirection: 'column', gap: 12, overflowY: 'auto' }}>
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
                  gap: 9,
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
                  Non-destructive over V2 & V1 ({(selectedFxClip.clip.startMs / 1000).toFixed(1)}s –{' '}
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

                {(
                  [
                    [
                      'Exposure',
                      selectedFxClip.clip.effect.exposure,
                      -2,
                      2,
                      0.05,
                      (v: number) =>
                        handleUpdateEffectLayer(selectedFxClip.trackId, selectedFxClip.clip.id, {
                          exposure: v,
                        }),
                    ],
                    [
                      'Vignette',
                      selectedFxClip.clip.effect.vignette,
                      0,
                      1,
                      0.05,
                      (v: number) =>
                        handleUpdateEffectLayer(selectedFxClip.trackId, selectedFxClip.clip.id, {
                          vignette: v,
                        }),
                    ],
                    [
                      'Blur (px)',
                      selectedFxClip.clip.effect.blurPx,
                      0,
                      20,
                      0.5,
                      (v: number) =>
                        handleUpdateEffectLayer(selectedFxClip.trackId, selectedFxClip.clip.id, {
                          blurPx: v,
                        }),
                    ],
                    [
                      'Saturation',
                      selectedFxClip.clip.effect.saturation,
                      0,
                      2,
                      0.05,
                      (v: number) =>
                        handleUpdateEffectLayer(selectedFxClip.trackId, selectedFxClip.clip.id, {
                          saturation: v,
                        }),
                    ],
                  ] as const
                ).map(([label, val, min, max, step, onChange]) => (
                  <div key={label} style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 11 }}>
                      <span style={{ color: '#d4d4d8' }}>{label}</span>
                      <span className="cutv2-mono" style={{ color: '#a1a1aa' }}>
                        {val.toFixed(2)}
                      </span>
                    </div>
                    <input
                      type="range"
                      aria-label={`FX ${label}`}
                      min={min}
                      max={max}
                      step={step}
                      value={val}
                      onChange={(e) => onChange(Number(e.target.value))}
                      style={{ accentColor: '#a855f7' }}
                    />
                  </div>
                ))}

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
                <span style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                  Title Overlay
                </span>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                  {(Object.keys(TITLE_PRESETS) as TitlePresetId[]).map((id) => (
                    <button
                      key={id}
                      type="button"
                      onClick={() => setTitlePreset(id)}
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
                  type="text"
                  aria-label="Title text"
                  value={titleText}
                  onChange={(e) => setTitleText(e.target.value)}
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
                  aria-label="Subtitle text"
                  value={titleSubtitle}
                  onChange={(e) => setTitleSubtitle(e.target.value)}
                  style={{
                    padding: '7px 10px',
                    borderRadius: 8,
                    border: '1px solid #27272a',
                    background: '#09090b',
                    color: '#cbd5e1',
                    fontSize: 12,
                  }}
                />

                <div style={{ borderTop: '1px solid #27272a', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 6 }}>
                    <span style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase' }}>
                      Captions (SRT / VTT)
                    </span>
                    <button
                      type="button"
                      disabled={autoCaptionRunning}
                      onClick={() => void handleAutoCaptions()}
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
        }}
      />
    </div>
  );
}

export default CutV2Page;
