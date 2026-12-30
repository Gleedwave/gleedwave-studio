import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Home,
  Maximize2,
  Minimize2,
  Download,
  Play,
  Pause,
  Upload,
  Sparkles,
  Sliders,
  Volume2,
  Type,
  RotateCcw,
  Plus,
} from 'lucide-react';
import type { Keyframe, Transform } from '../cut-v2/core/schema.ts';
import { evaluateTransform } from '../cut-v2/compositor/keyframes.ts';
import { parseCubeLut } from '../cut-v2/color/lutParser.ts';
import type { ParsedLut } from '../cut-v2/color/lutParser.ts';
import { DEFAULT_COLOR_GRADE, applyColorGrade } from '../cut-v2/color/colorPipeline.ts';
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
  formatVttTimestamp,
  getActiveCue,
  parseCaptions,
} from '../cut-v2/graphics/captions.ts';
import {
  TITLE_PRESETS,
  createTitleFromPreset,
  evaluateTitleAnimation,
} from '../cut-v2/graphics/titleTemplates.ts';
import type { TitlePresetId } from '../cut-v2/graphics/titleTemplates.ts';
import { ScopesCanvas } from '../cut-v2/ui/ScopesCanvas.tsx';
import { WaveformCanvas } from '../cut-v2/ui/WaveformCanvas.tsx';
import { ExportDialog } from '../cut-v2/ui/ExportDialog.tsx';

type InspectorTab = 'color' | 'audio' | 'graphics';
type SelectedTrack = 'video' | 'title' | 'captions' | 'audio';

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

export function CutV2Page() {
  const rootRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const imageRef = useRef<HTMLImageElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const lutInputRef = useRef<HTMLInputElement | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const stripNodesRef = useRef<ChannelStripNodes | null>(null);

  const [isFullscreen, setIsFullscreen] = useState(false);
  const [exportOpen, setExportOpen] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('color');
  const [selectedTrack, setSelectedTrack] = useState<SelectedTrack>('video');

  // Media & playback state
  const [mediaKind, setMediaKind] = useState<'demo' | 'video' | 'image'>('demo');
  const [mediaName, setMediaName] = useState('Studio Demo Clip');
  const [mediaUrl, setMediaUrl] = useState<string | null>(null);
  const [durationMs, setDurationMs] = useState(DEMO_DURATION_MS);
  const [playheadMs, setPlayheadMs] = useState(1200);
  const [isPlaying, setIsPlaying] = useState(false);
  const [inPointMs, setInPointMs] = useState(0);
  const [outPointMs, setOutPointMs] = useState(DEMO_DURATION_MS);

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

  // Audio strip & PCM analysis state
  const [audioStrip, setAudioStrip] = useState<AudioStrip>({ ...DEFAULT_AUDIO_STRIP });
  const [audioPcm, setAudioPcm] = useState<Float32Array>(() => createDemoAudioPcm(10, 48_000));

  // Graphics: Title overlay & Captions
  const [titlePreset, setTitlePreset] = useState<TitlePresetId>('lowerThird');
  const [titleText, setTitleText] = useState('Gleedwave Cut v2');
  const [titleSubtitle, setTitleSubtitle] = useState('WebCodecs · Color Scopes · LUFS');
  const [captionsText, setCaptionsText] = useState(DEFAULT_SRT);

  const activeLut = useMemo<ParsedLut | null>(() => {
    if (lutPresetId === 'custom') return customLut;
    const entry = BUILTIN_LUTS[lutPresetId];
    if (!entry || !entry.cube) return null;
    return parseCubeLut(entry.cube);
  }, [lutPresetId, customLut]);

  const effectiveGrade = useMemo<ColorGrade>(
    () => ({ ...grade, lut: activeLut }),
    [grade, activeLut]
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

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      if (e.key === 'f' || e.key === 'F') {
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
  }, [toggleFullscreen, isFullscreen]);

  // Playback loop
  useEffect(() => {
    if (!isPlaying) {
      if (videoRef.current && !videoRef.current.paused) {
        videoRef.current.pause();
      }
      return;
    }

    if (mediaKind === 'video' && videoRef.current) {
      videoRef.current.currentTime = playheadMs / 1000;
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
          return 0;
        }
        return next;
      });
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, durationMs, mediaKind]);

  // Render preview canvas with evaluated transform + colorPipeline + computeVideoScopes
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return;

    ctx.save();
    ctx.fillStyle = '#09090b';
    ctx.fillRect(0, 0, PREVIEW_W, PREVIEW_H);

    // Apply keyframed transform around frame center
    ctx.translate(PREVIEW_W / 2 + evaluatedTransform.x, PREVIEW_H / 2 + evaluatedTransform.y);
    ctx.rotate((evaluatedTransform.rotation * Math.PI) / 180);
    ctx.scale(evaluatedTransform.scaleX, evaluatedTransform.scaleY);
    ctx.globalAlpha = evaluatedTransform.opacity;
    ctx.translate(-PREVIEW_W / 2, -PREVIEW_H / 2);

    if (mediaKind === 'video' && videoRef.current && videoRef.current.readyState >= 2) {
      ctx.drawImage(videoRef.current, 0, 0, PREVIEW_W, PREVIEW_H);
    } else if (mediaKind === 'image' && imageRef.current && imageRef.current.complete) {
      ctx.drawImage(imageRef.current, 0, 0, PREVIEW_W, PREVIEW_H);
    } else {
      drawProceduralDemoFrame(ctx, PREVIEW_W, PREVIEW_H, playheadMs);
    }
    ctx.restore();

    // Run CPU colorPipeline + scopes
    const frame = ctx.getImageData(0, 0, PREVIEW_W, PREVIEW_H);
    applyColorGrade(frame, effectiveGrade, { inPlace: true });
    ctx.putImageData(frame, 0, 0);

    const nextScopes = computeVideoScopes(frame, {
      waveformWidth: 96,
      waveformBins: 48,
      vectorscopeSize: 64,
      maxSamplePixels: 16_384,
    });
    setScopes(nextScopes);
  }, [playheadMs, mediaKind, evaluatedTransform, effectiveGrade]);

  // Scrubbing video element when paused
  const handleScrub = (ms: number) => {
    const clamped = Math.max(0, Math.min(durationMs, ms));
    setPlayheadMs(clamped);
    if (mediaKind === 'video' && videoRef.current) {
      videoRef.current.currentTime = clamped / 1000;
    }
  };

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
        .cutv2-main {
          flex: 1;
          display: grid;
          grid-template-columns: minmax(0, 1fr) 340px;
          gap: 12px;
          padding: 12px;
          min-height: 0;
        }
        .cutv2-left {
          display: flex;
          flex-direction: column;
          gap: 12px;
          min-width: 0;
        }
        .cutv2-inspector {
          background: #111115;
          border: 1px solid #1f2430;
          border-radius: 12px;
          display: flex;
          flex-direction: column;
          min-width: 0;
          overflow: hidden;
        }
        .cutv2-header {
          height: 52px;
          padding: 0 14px;
          background: #111115;
          border-bottom: 1px solid #1f2430;
          display: flex;
          align-items: center;
          justify-content: space-between;
          gap: 10px;
          flex-shrink: 0;
        }
        @media (max-width: 960px) {
          .cutv2-main {
            grid-template-columns: minmax(0, 1fr);
          }
          .cutv2-header {
            height: auto;
            padding: 10px 12px;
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

      {/* Top Header */}
      <header className="cutv2-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <Link
            to="/"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '6px 10px',
              borderRadius: 8,
              border: '1px solid #1f2430',
              background: '#09090b',
              color: '#e2e8f0',
              fontSize: 12,
              fontWeight: 600,
              textDecoration: 'none',
            }}
          >
            <Home size={14} /> Home
          </Link>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
            <span style={{ fontWeight: 700, fontSize: 14, letterSpacing: '-0.01em' }}>
              Gleedwave Cut v2
            </span>
            <span
              style={{
                fontSize: 10,
                fontWeight: 700,
                textTransform: 'uppercase',
                letterSpacing: '0.06em',
                padding: '2px 7px',
                borderRadius: 999,
                background: 'rgba(37, 99, 235, 0.18)',
                border: '1px solid rgba(37, 99, 235, 0.45)',
                color: '#93c5fd',
              }}
            >
              Preview
            </span>
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <span
            style={{
              fontFamily: '"JetBrains Mono", monospace',
              fontSize: 12,
              color: '#94a3b8',
              padding: '4px 8px',
              borderRadius: 6,
              background: '#09090b',
              border: '1px solid #1f2430',
            }}
          >
            {formatVttTimestamp(playheadMs)} / {formatVttTimestamp(durationMs)}
          </span>

          <button
            type="button"
            onClick={() => void toggleFullscreen()}
            title="Full Screen (F / Esc)"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '6px 10px',
              borderRadius: 8,
              border: '1px solid #1f2430',
              background: '#09090b',
              color: '#cbd5e1',
              fontSize: 12,
              fontWeight: 600,
              cursor: 'pointer',
            }}
          >
            {isFullscreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
            <span>Full Screen</span>
          </button>

          <button
            type="button"
            onClick={() => setExportOpen(true)}
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              padding: '7px 14px',
              borderRadius: 8,
              border: '1px solid #2563eb',
              background: '#2563eb',
              color: '#ffffff',
              fontSize: 12,
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            <Download size={14} /> Export
          </button>
        </div>
      </header>

      {/* Main Workspace */}
      <main className="cutv2-main">
        {/* Left: Preview Stage + Timeline Strip */}
        <div className="cutv2-left">
          {/* Preview Stage */}
          <section
            style={{
              background: '#111115',
              border: '1px solid #1f2430',
              borderRadius: 12,
              padding: 12,
              display: 'flex',
              flexDirection: 'column',
              gap: 10,
            }}
          >
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 8,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 12, fontWeight: 600, color: '#e2e8f0' }}>{mediaName}</span>
                <span style={{ fontSize: 11, color: '#64748b' }}>
                  Scale {evaluatedTransform.scaleX.toFixed(2)}x · Rot {evaluatedTransform.rotation.toFixed(1)}°
                </span>
              </div>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '5px 10px',
                  borderRadius: 7,
                  border: '1px solid #1f2430',
                  background: '#09090b',
                  color: '#cbd5e1',
                  fontSize: 12,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <Upload size={13} /> Load Video / Image
              </button>
            </div>

            {/* 16:9 Canvas Stage with Title & Caption Overlays */}
            <div
              style={{
                position: 'relative',
                width: '100%',
                aspectRatio: '16 / 9',
                background: '#09090b',
                borderRadius: 10,
                border: '1px solid #1f2430',
                overflow: 'hidden',
              }}
            >
              <canvas
                ref={canvasRef}
                width={PREVIEW_W}
                height={PREVIEW_H}
                style={{ width: '100%', height: '100%', display: 'block', objectFit: 'contain' }}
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
                    boxShadow: titleOverlay.style.shadow,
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
                    <div style={{ fontSize: 11, color: '#cbd5e1', marginTop: 2 }}>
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
                    background: 'rgba(9, 9, 11, 0.82)',
                    border: '1px solid rgba(255, 255, 255, 0.12)',
                    borderRadius: 6,
                    padding: '5px 12px',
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

            {/* Transport Controls */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <button
                type="button"
                aria-label={isPlaying ? 'Pause' : 'Play'}
                onClick={() => {
                  ensureAudioStripNodes();
                  setIsPlaying((p) => !p);
                }}
                style={{
                  width: 34,
                  height: 34,
                  borderRadius: 8,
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
                {isPlaying ? <Pause size={15} /> : <Play size={15} />}
              </button>

              <input
                type="range"
                aria-label="Playhead scrub"
                min={0}
                max={durationMs}
                step={20}
                value={Math.round(playheadMs)}
                onChange={(e) => handleScrub(Number(e.target.value))}
                style={{ flex: 1, accentColor: '#2563eb', cursor: 'pointer' }}
              />

              <button
                type="button"
                onClick={() => setInPointMs(Math.round(playheadMs))}
                title="Set In Point"
                style={{
                  padding: '5px 8px',
                  borderRadius: 6,
                  border: '1px solid #1f2430',
                  background: '#09090b',
                  color: '#94a3b8',
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                In
              </button>
              <button
                type="button"
                onClick={() => setOutPointMs(Math.round(playheadMs))}
                title="Set Out Point"
                style={{
                  padding: '5px 8px',
                  borderRadius: 6,
                  border: '1px solid #1f2430',
                  background: '#09090b',
                  color: '#94a3b8',
                  fontSize: 11,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Out
              </button>
            </div>
          </section>

          {/* Bottom Multi-Track Timeline Strip */}
          <section
            style={{
              background: '#111115',
              border: '1px solid #1f2430',
              borderRadius: 12,
              padding: 12,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
              <span style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                Timeline · {selectedTrack.toUpperCase()} Selected
              </span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ fontSize: 11, color: '#64748b' }}>
                  In {(inPointMs / 1000).toFixed(1)}s – Out {(outPointMs / 1000).toFixed(1)}s
                </span>
                <button
                  type="button"
                  onClick={handleAddScaleKeyframe}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                    padding: '4px 9px',
                    borderRadius: 6,
                    border: '1px solid #1f2430',
                    background: '#09090b',
                    color: '#e2e8f0',
                    fontSize: 11,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <Plus size={12} /> Keyframe
                </button>
              </div>
            </div>

            {/* Track Rows */}
            <div style={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 6 }}>
              {/* V1 Video + Keyframe Diamonds */}
              <div
                onClick={() => setSelectedTrack('video')}
                style={{
                  position: 'relative',
                  height: 32,
                  borderRadius: 7,
                  border: '1px solid',
                  borderColor: selectedTrack === 'video' ? '#2563eb' : '#1f2430',
                  background: 'rgba(37, 99, 235, 0.14)',
                  padding: '0 10px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  cursor: 'pointer',
                }}
              >
                <span style={{ fontSize: 11, fontWeight: 600, color: '#bfdbfe' }}>
                  V1 · {mediaName}
                </span>
                {scaleKeyframes.map((kf) => {
                  const pct = durationMs > 0 ? Math.min(100, Math.max(0, (kf.timeMs / durationMs) * 100)) : 0;
                  return (
                    <button
                      key={kf.timeMs}
                      type="button"
                      title={`Scale keyframe ${kf.value}x @ ${kf.timeMs}ms (${kf.easing ?? 'linear'})`}
                      onClick={(e) => {
                        e.stopPropagation();
                        handleScrub(kf.timeMs);
                      }}
                      style={{
                        position: 'absolute',
                        left: `calc(${pct}% - 5px)`,
                        top: '50%',
                        width: 10,
                        height: 10,
                        padding: 0,
                        transform: 'translateY(-50%) rotate(45deg)',
                        background: '#facc15',
                        border: '1px solid #09090b',
                        cursor: 'pointer',
                      }}
                    />
                  );
                })}
              </div>

              {/* T1 Title Track */}
              <div
                onClick={() => {
                  setSelectedTrack('title');
                  setInspectorTab('graphics');
                }}
                style={{
                  height: 26,
                  borderRadius: 7,
                  border: '1px solid',
                  borderColor: selectedTrack === 'title' ? '#2563eb' : '#1f2430',
                  background: 'rgba(139, 92, 246, 0.14)',
                  padding: '0 10px',
                  display: 'flex',
                  alignItems: 'center',
                  fontSize: 11,
                  color: '#ddd6fe',
                  cursor: 'pointer',
                }}
              >
                T1 · {TITLE_PRESETS[titlePreset].label}: &ldquo;{titleText}&rdquo;
              </div>

              {/* C1 Captions Track */}
              <div
                onClick={() => {
                  setSelectedTrack('captions');
                  setInspectorTab('graphics');
                }}
                style={{
                  height: 26,
                  borderRadius: 7,
                  border: '1px solid',
                  borderColor: selectedTrack === 'captions' ? '#2563eb' : '#1f2430',
                  background: 'rgba(16, 185, 129, 0.12)',
                  padding: '0 10px',
                  display: 'flex',
                  alignItems: 'center',
                  fontSize: 11,
                  color: '#a7f3d0',
                  cursor: 'pointer',
                }}
              >
                C1 · Captions ({captionCues.length} cues)
              </div>

              {/* A1 Audio Waveform Track */}
              <div
                onClick={() => {
                  setSelectedTrack('audio');
                  setInspectorTab('audio');
                }}
                style={{
                  borderRadius: 7,
                  border: '1px solid',
                  borderColor: selectedTrack === 'audio' ? '#2563eb' : '#1f2430',
                  overflow: 'hidden',
                  cursor: 'pointer',
                }}
              >
                <WaveformCanvas
                  waveform={waveform}
                  playheadFraction={playheadFraction}
                  height={38}
                  color="#38bdf8"
                />
              </div>

              {/* Global Playhead Line */}
              <div
                style={{
                  position: 'absolute',
                  top: 0,
                  bottom: 0,
                  left: `${playheadFraction * 100}%`,
                  width: 1.5,
                  background: '#2563eb',
                  pointerEvents: 'none',
                }}
              />
            </div>
          </section>
        </div>

        {/* Right: Tabbed Inspector (Color & Scopes | Audio | Graphics) */}
        <aside className="cutv2-inspector">
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(3, 1fr)',
              borderBottom: '1px solid #1f2430',
              background: '#09090b',
            }}
          >
            {(
              [
                ['color', 'Color', Sliders],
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
                    gap: 6,
                    padding: '10px 8px',
                    background: active ? '#111115' : 'transparent',
                    border: 'none',
                    borderBottom: active ? '2px solid #2563eb' : '2px solid transparent',
                    color: active ? '#f8fafc' : '#94a3b8',
                    fontSize: 12,
                    fontWeight: 600,
                    cursor: 'pointer',
                  }}
                >
                  <Icon size={14} /> {label}
                </button>
              );
            })}
          </div>

          <div style={{ padding: 14, display: 'flex', flexDirection: 'column', gap: 14, overflowY: 'auto' }}>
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
                      border: '1px solid #1f2430',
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
                        border: '1px solid #1f2430',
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
                      border: '1px solid #1f2430',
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

                <div style={{ borderTop: '1px solid #1f2430', paddingTop: 12 }}>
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
                        border: '1px solid #1f2430',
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
                <div style={{ display: 'flex', flexDirection: 'column', gap: 10, borderTop: '1px solid #1f2430', paddingTop: 12 }}>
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
                          border: '1px solid #1f2430',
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
                          borderColor: audioStrip.muted ? '#ef4444' : '#1f2430',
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
                        borderColor: titlePreset === id ? '#2563eb' : '#1f2430',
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
                    border: '1px solid #1f2430',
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
                    border: '1px solid #1f2430',
                    background: '#09090b',
                    color: '#cbd5e1',
                    fontSize: 12,
                  }}
                />

                <div style={{ borderTop: '1px solid #1f2430', paddingTop: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase' }}>
                      Captions (SRT / VTT)
                    </span>
                    <button
                      type="button"
                      onClick={() => setCaptionsText(formatSrt(captionCues))}
                      style={{
                        padding: '2px 7px',
                        borderRadius: 5,
                        border: '1px solid #1f2430',
                        background: '#09090b',
                        color: '#94a3b8',
                        fontSize: 10,
                        cursor: 'pointer',
                      }}
                    >
                      Format SRT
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
                      border: '1px solid #1f2430',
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
