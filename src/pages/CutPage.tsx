import {
  useEffect,
  useRef,
  useState,
  useCallback,
  useMemo,
  type ChangeEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { FFmpeg } from '@ffmpeg/ffmpeg';
import { fetchFile } from '@ffmpeg/util';
import {
  Upload,
  Play,
  Pause,
  Scissors,
  Film,
  ShieldCheck,
  ShieldAlert,
  Sparkles,
  Loader2,
  Download,
  CheckCircle2,
  Cpu,
  Volume2,
  VolumeX,
  Trash2,
  ArrowLeft,
  ArrowRight,
  ZoomIn,
  ZoomOut,
  Type,
  Music,
  Eye,
  EyeOff,
  SkipBack,
} from 'lucide-react';
import { EditorToolbar } from '../components/EditorToolbar';
import { useStudioProject } from '../utils/projectStore';

type ExportMode = 'copy' | 'mp4-reencode' | 'audio-wav';
type TrackId = 'V1' | 'A1' | 'T1';
type OverlayPosition = 'top' | 'center' | 'bottom';

interface MediaAsset {
  id: string;
  name: string;
  kind: 'video' | 'audio';
  blob: Blob;
  url: string;
  duration: number;
}

interface MediaClip {
  id: string;
  mediaId: string;
  name: string;
  sourceStart: number;
  sourceEnd: number;
  sourceDuration: number;
}

interface TextClip {
  id: string;
  text: string;
  start: number;
  duration: number;
  color: string;
  bgColor: string;
  fontSize: number;
  position: OverlayPosition;
}

interface SelectedClipRef {
  track: TrackId;
  id: string;
}

interface CutPersistedState {
  exportMode: ExportMode;
  zoom: number;
  v1Muted: boolean;
  a1Muted: boolean;
  t1Visible: boolean;
  textClips: TextClip[];
}

interface FfmpegManifest {
  coreUrl: string;
  wasmParts: string[];
  totalBytes: number;
}

interface PlacedClip<T> {
  clip: T;
  timelineStart: number;
  timelineEnd: number;
  duration: number;
}

const DEFAULT_PERSISTED_STATE: CutPersistedState = {
  exportMode: 'copy',
  zoom: 90,
  v1Muted: false,
  a1Muted: false,
  t1Visible: true,
  textClips: [
    {
      id: 't1-intro',
      text: 'Gleedwave Cut',
      start: 0.4,
      duration: 2.8,
      color: '#ffffff',
      bgColor: 'rgba(15, 23, 42, 0.72)',
      fontSize: 28,
      position: 'bottom',
    },
  ],
};

function fmtTimecode(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00.0';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const d = Math.floor((sec % 1) * 10);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${d}`;
}

function getFileExtension(name: string): string {
  const match = /\.([a-zA-Z0-9]+)$/.exec(name);
  return match ? match[1].toLowerCase() : 'mp4';
}

function makeId(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

function layoutSequentialClips(clips: MediaClip[]): PlacedClip<MediaClip>[] {
  let cursor = 0;
  return clips.map((clip) => {
    const dur = Math.max(0.2, clip.sourceEnd - clip.sourceStart);
    const placed: PlacedClip<MediaClip> = {
      clip,
      timelineStart: cursor,
      timelineEnd: cursor + dur,
      duration: dur,
    };
    cursor += dur;
    return placed;
  });
}

function probeMediaDuration(url: string, kind: 'video' | 'audio'): Promise<number> {
  return new Promise((resolve) => {
    const el = document.createElement(kind);
    el.preload = 'metadata';
    const done = (val: number) => {
      el.removeAttribute('src');
      el.load();
      resolve(Number.isFinite(val) && val > 0.1 ? val : 4);
    };
    el.onloadedmetadata = () => done(el.duration);
    el.onerror = () => done(4);
    el.src = url;
  });
}

/**
 * Generates a real 4-second procedural WebM clip in-browser via Canvas + MediaRecorder
 * so users can test multi-clip splitting, reordering, overlays, and ffmpeg.wasm export right away.
 */
async function generateSampleVideoBlob(clipIndex: number): Promise<Blob> {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 360;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Canvas 2D context unavailable.');
  }

  const mimeCandidates = [
    'video/webm;codecs=vp8',
    'video/webm;codecs=vp9',
    'video/webm',
  ];
  const mimeType =
    mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) ?? '';

  const stream = canvas.captureStream(30);
  const recorder = new MediaRecorder(
    stream,
    mimeType ? { mimeType } : undefined,
  );
  const chunks: BlobPart[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data.size > 0) chunks.push(ev.data);
  };

  const stopped = new Promise<Blob>((resolve) => {
    recorder.onstop = () => {
      resolve(new Blob(chunks, { type: mimeType || 'video/webm' }));
    };
  });

  const palettes: [string, string, string][] = [
    ['#f8fafc', '#dbeafe', '#2563eb'],
    ['#f0fdfa', '#ccfbf1', '#0d9488'],
    ['#eef2ff', '#e0e7ff', '#4f46e5'],
  ];
  const [bgA, bgB, accent] = palettes[(clipIndex - 1) % palettes.length];

  recorder.start(100);
  const totalMs = 4000;
  const startMs = performance.now();

  await new Promise<void>((resolve) => {
    const drawFrame = () => {
      const elapsed = performance.now() - startMs;
      const t = Math.min(1, elapsed / totalMs);

      const grad = ctx.createLinearGradient(0, 0, 640, 360);
      grad.addColorStop(0, bgA);
      grad.addColorStop(1, bgB);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, 640, 360);

      ctx.beginPath();
      ctx.strokeStyle = accent;
      ctx.lineWidth = 4;
      for (let x = 0; x <= 640; x += 8) {
        const y = 220 + Math.sin(x * 0.02 + t * Math.PI * 6 + clipIndex) * 34;
        if (x === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();

      const orbX = 110 + t * 420;
      ctx.fillStyle = `${accent}33`;
      ctx.beginPath();
      ctx.arc(orbX, 124, 44, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#0f172a';
      ctx.font = '700 28px -apple-system, BlinkMacSystemFont, sans-serif';
      ctx.fillText(`Gleedwave Cut · Sample #${clipIndex}`, 42, 72);

      ctx.fillStyle = '#475569';
      ctx.font = '600 18px ui-monospace, monospace';
      ctx.fillText(`Timecode ${(elapsed / 1000).toFixed(2)}s / 4.00s`, 42, 108);

      if (elapsed < totalMs) {
        requestAnimationFrame(drawFrame);
      } else {
        resolve();
      }
    };
    drawFrame();
  });

  recorder.stop();
  stream.getTracks().forEach((tr) => tr.stop());
  return stopped;
}

export default function CutPage() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const videoInputRef = useRef<HTMLInputElement | null>(null);
  const audioInputRef = useRef<HTMLInputElement | null>(null);
  const tracksCanvasRef = useRef<HTMLDivElement | null>(null);
  const ffmpegRef = useRef<FFmpeg | null>(null);
  const mediaBinRef = useRef<Map<string, MediaAsset>>(new Map());
  const sampleCounterRef = useRef(0);
  const scrubbingRef = useRef(false);
  const activeVideoUrlRef = useRef<string | null>(null);
  const activeAudioUrlRef = useRef<string | null>(null);

  const {
    projectName,
    setProjectName,
    data: persisted,
    setData: setPersisted,
    saveStatus,
  } = useStudioProject<CutPersistedState>({
    toolId: 'cut',
    defaultName: 'Multi-Track Edit',
    initialData: DEFAULT_PERSISTED_STATE,
    getSummary: (s) => `${s.textClips.length} T1 overlays · ${s.exportMode}`,
  });

  const [videoClips, setVideoClips] = useState<MediaClip[]>([]);
  const [audioClips, setAudioClips] = useState<MediaClip[]>([]);
  const [selected, setSelected] = useState<SelectedClipRef | null>({
    track: 'T1',
    id: DEFAULT_PERSISTED_STATE.textClips[0].id,
  });

  const [playhead, setPlayhead] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);

  const [outputUrl, setOutputUrl] = useState<string | null>(null);
  const [outputName, setOutputName] = useState('');
  const [ffmpegStatus, setFfmpegStatus] = useState<
    'idle' | 'loading' | 'ready' | 'processing' | 'error'
  >('idle');
  const [progress, setProgress] = useState(0);
  const [statusMessage, setStatusMessage] = useState(
    'Self-hosted ffmpeg.wasm core loads on demand (0 KB until used).',
  );
  const [lastLog, setLastLog] = useState('');
  const [generatingSample, setGeneratingSample] = useState(false);

  const { exportMode, zoom, v1Muted, a1Muted, t1Visible, textClips } = persisted;
  const isolated =
    typeof window !== 'undefined' && Boolean(window.crossOriginIsolated);

  const patchPersisted = useCallback(
    (partial: Partial<CutPersistedState>) => {
      setPersisted((prev) => ({ ...prev, ...partial }));
    },
    [setPersisted],
  );

  // Clean up object URLs on unmount
  useEffect(() => {
    const bin = mediaBinRef.current;
    return () => {
      bin.forEach((asset) => URL.revokeObjectURL(asset.url));
      bin.clear();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (outputUrl) URL.revokeObjectURL(outputUrl);
    };
  }, [outputUrl]);

  const placedV1 = useMemo(() => layoutSequentialClips(videoClips), [videoClips]);
  const placedA1 = useMemo(() => layoutSequentialClips(audioClips), [audioClips]);

  const totalDuration = useMemo(() => {
    const v1End = placedV1.length > 0 ? placedV1[placedV1.length - 1].timelineEnd : 0;
    const a1End = placedA1.length > 0 ? placedA1[placedA1.length - 1].timelineEnd : 0;
    const t1End = textClips.reduce(
      (max, clip) => Math.max(max, clip.start + clip.duration),
      0,
    );
    return Math.max(6, Number(Math.max(v1End, a1End, t1End).toFixed(2)));
  }, [placedV1, placedA1, textClips]);

  const timelineWidthPx = Math.max(640, Math.ceil((totalDuration + 1) * zoom));

  const activeV1Placement = useMemo(() => {
    if (placedV1.length === 0) return null;
    const found = placedV1.find(
      (p) => playhead >= p.timelineStart && playhead < p.timelineEnd,
    );
    if (found) return found;
    if (playhead >= placedV1[placedV1.length - 1].timelineEnd) {
      return placedV1[placedV1.length - 1];
    }
    return placedV1[0];
  }, [placedV1, playhead]);

  const activeA1Placement = useMemo(() => {
    if (placedA1.length === 0) return null;
    return (
      placedA1.find(
        (p) => playhead >= p.timelineStart && playhead < p.timelineEnd,
      ) ?? null
    );
  }, [placedA1, playhead]);

  const activeTextClips = useMemo(() => {
    if (!t1Visible) return [];
    return textClips.filter(
      (clip) => playhead >= clip.start && playhead <= clip.start + clip.duration,
    );
  }, [t1Visible, textClips, playhead]);

  // Keep <video> and <audio> synced with playhead, active clip, and mute states
  useEffect(() => {
    const video = videoRef.current;
    if (video) {
      video.muted = v1Muted;
      if (activeV1Placement) {
        const asset = mediaBinRef.current.get(activeV1Placement.clip.mediaId);
        if (asset) {
          if (activeVideoUrlRef.current !== asset.url) {
            activeVideoUrlRef.current = asset.url;
            video.src = asset.url;
          }
          const targetSourceTime = Math.min(
            activeV1Placement.clip.sourceEnd,
            Math.max(
              activeV1Placement.clip.sourceStart,
              activeV1Placement.clip.sourceStart +
                (playhead - activeV1Placement.timelineStart),
            ),
          );
          if (Math.abs(video.currentTime - targetSourceTime) > 0.16) {
            try {
              video.currentTime = targetSourceTime;
            } catch {
              // Ignore seek while metadata is still loading.
            }
          }
          if (isPlaying && video.paused) {
            void video.play().catch(() => {});
          } else if (!isPlaying && !video.paused) {
            video.pause();
          }
        }
      } else {
        if (!video.paused) video.pause();
      }
    }

    const audio = audioRef.current;
    if (audio) {
      audio.muted = a1Muted;
      if (activeA1Placement) {
        const asset = mediaBinRef.current.get(activeA1Placement.clip.mediaId);
        if (asset) {
          if (activeAudioUrlRef.current !== asset.url) {
            activeAudioUrlRef.current = asset.url;
            audio.src = asset.url;
          }
          const targetSourceTime = Math.min(
            activeA1Placement.clip.sourceEnd,
            Math.max(
              activeA1Placement.clip.sourceStart,
              activeA1Placement.clip.sourceStart +
                (playhead - activeA1Placement.timelineStart),
            ),
          );
          if (Math.abs(audio.currentTime - targetSourceTime) > 0.2) {
            try {
              audio.currentTime = targetSourceTime;
            } catch {
              // Ignore seek while audio metadata loads.
            }
          }
          if (isPlaying && !a1Muted && audio.paused) {
            void audio.play().catch(() => {});
          } else if ((!isPlaying || a1Muted) && !audio.paused) {
            audio.pause();
          }
        }
      } else if (!audio.paused) {
        audio.pause();
      }
    }
  }, [activeV1Placement, activeA1Placement, playhead, isPlaying, v1Muted, a1Muted]);

  // Smooth master clock driving multi-clip playback across V1 / A1 / T1
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    let lastTs = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.1, (now - lastTs) / 1000);
      lastTs = now;
      setPlayhead((prev) => {
        const next = prev + dt;
        if (next >= totalDuration) {
          setIsPlaying(false);
          return totalDuration;
        }
        return next;
      });
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, totalDuration]);

  const addVideoAsset = useCallback(async (blob: Blob, name: string) => {
    const url = URL.createObjectURL(blob);
    const dur = await probeMediaDuration(url, 'video');
    const mediaId = makeId('vid');
    mediaBinRef.current.set(mediaId, {
      id: mediaId,
      name,
      kind: 'video',
      blob,
      url,
      duration: dur,
    });
    const clipId = makeId('v1');
    const newClip: MediaClip = {
      id: clipId,
      mediaId,
      name,
      sourceStart: 0,
      sourceEnd: Number(dur.toFixed(2)),
      sourceDuration: Number(dur.toFixed(2)),
    };
    setVideoClips((prev) => [...prev, newClip]);
    setSelected({ track: 'V1', id: clipId });
    setStatusMessage(`Added "${name}" (${fmtTimecode(dur)}) to V1.`);
  }, []);

  const addAudioAsset = useCallback(async (blob: Blob, name: string) => {
    const url = URL.createObjectURL(blob);
    const dur = await probeMediaDuration(url, 'audio');
    const mediaId = makeId('aud');
    mediaBinRef.current.set(mediaId, {
      id: mediaId,
      name,
      kind: 'audio',
      blob,
      url,
      duration: dur,
    });
    const clipId = makeId('a1');
    const newClip: MediaClip = {
      id: clipId,
      mediaId,
      name,
      sourceStart: 0,
      sourceEnd: Number(dur.toFixed(2)),
      sourceDuration: Number(dur.toFixed(2)),
    };
    setAudioClips((prev) => [...prev, newClip]);
    setSelected({ track: 'A1', id: clipId });
    setStatusMessage(`Added "${name}" (${fmtTimecode(dur)}) to A1.`);
  }, []);

  const handleImportVideos = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    for (const file of files) {
      await addVideoAsset(file, file.name);
    }
    e.target.value = '';
  };

  const handleImportAudio = async (e: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files ?? []);
    for (const file of files) {
      await addAudioAsset(file, file.name);
    }
    e.target.value = '';
  };

  const handleGenerateSample = async () => {
    try {
      setGeneratingSample(true);
      sampleCounterRef.current += 1;
      const idx = sampleCounterRef.current;
      setStatusMessage(`Recording 4s procedural WebM sample #${idx} locally…`);
      const blob = await generateSampleVideoBlob(idx);
      await addVideoAsset(blob, `sample-clip-${idx}.webm`);
    } catch (err) {
      setStatusMessage(
        err instanceof Error ? err.message : 'Unable to generate sample clip.',
      );
    } finally {
      setGeneratingSample(false);
    }
  };

  const handleAddTextClip = useCallback(() => {
    const id = makeId('t1');
    const nextClip: TextClip = {
      id,
      text: 'Title Overlay',
      start: Number(Math.max(0, playhead).toFixed(2)),
      duration: 2.5,
      color: '#ffffff',
      bgColor: 'rgba(15, 23, 42, 0.72)',
      fontSize: 28,
      position: 'bottom',
    };
    setPersisted((prev) => ({
      ...prev,
      t1Visible: true,
      textClips: [...prev.textClips, nextClip],
    }));
    setSelected({ track: 'T1', id });
  }, [playhead, setPersisted]);

  const handleSplitAtPlayhead = useCallback(() => {
    const minSlice = 0.2;

    // Try splitting selected clip first; fall back to active V1 clip under playhead
    const targetTrack: TrackId | null = selected?.track ?? (activeV1Placement ? 'V1' : null);
    if (!targetTrack) return;

    if (targetTrack === 'V1') {
      const targetPlacement =
        placedV1.find((p) => p.clip.id === selected?.id) ?? activeV1Placement;
      if (!targetPlacement) return;
      const offset = playhead - targetPlacement.timelineStart;
      if (offset <= minSlice || offset >= targetPlacement.duration - minSlice) {
        setStatusMessage('Move the playhead inside the video clip to split it.');
        return;
      }
      const splitSourceTime = Number(
        (targetPlacement.clip.sourceStart + offset).toFixed(2),
      );
      const secondId = makeId('v1');
      setVideoClips((prev) => {
        const idx = prev.findIndex((c) => c.id === targetPlacement.clip.id);
        if (idx === -1) return prev;
        const orig = prev[idx];
        const firstPart: MediaClip = { ...orig, sourceEnd: splitSourceTime };
        const secondPart: MediaClip = {
          ...orig,
          id: secondId,
          name: `${orig.name} (Part 2)`,
          sourceStart: splitSourceTime,
        };
        const copy = [...prev];
        copy.splice(idx, 1, firstPart, secondPart);
        return copy;
      });
      setSelected({ track: 'V1', id: secondId });
      setStatusMessage(`Split V1 clip at ${fmtTimecode(playhead)}.`);
      return;
    }

    if (targetTrack === 'A1') {
      const targetPlacement =
        placedA1.find((p) => p.clip.id === selected?.id) ?? activeA1Placement;
      if (!targetPlacement) return;
      const offset = playhead - targetPlacement.timelineStart;
      if (offset <= minSlice || offset >= targetPlacement.duration - minSlice) {
        setStatusMessage('Move the playhead inside the audio clip to split it.');
        return;
      }
      const splitSourceTime = Number(
        (targetPlacement.clip.sourceStart + offset).toFixed(2),
      );
      const secondId = makeId('a1');
      setAudioClips((prev) => {
        const idx = prev.findIndex((c) => c.id === targetPlacement.clip.id);
        if (idx === -1) return prev;
        const orig = prev[idx];
        const firstPart: MediaClip = { ...orig, sourceEnd: splitSourceTime };
        const secondPart: MediaClip = {
          ...orig,
          id: secondId,
          name: `${orig.name} (Part 2)`,
          sourceStart: splitSourceTime,
        };
        const copy = [...prev];
        copy.splice(idx, 1, firstPart, secondPart);
        return copy;
      });
      setSelected({ track: 'A1', id: secondId });
      setStatusMessage(`Split A1 clip at ${fmtTimecode(playhead)}.`);
      return;
    }

    if (targetTrack === 'T1' && selected) {
      const target = textClips.find((t) => t.id === selected.id);
      if (!target) return;
      const offset = playhead - target.start;
      if (offset <= minSlice || offset >= target.duration - minSlice) {
        setStatusMessage('Move the playhead inside the text clip to split it.');
        return;
      }
      const secondId = makeId('t1');
      setPersisted((prev) => {
        const idx = prev.textClips.findIndex((t) => t.id === target.id);
        if (idx === -1) return prev;
        const orig = prev.textClips[idx];
        const part1: TextClip = { ...orig, duration: Number(offset.toFixed(2)) };
        const part2: TextClip = {
          ...orig,
          id: secondId,
          start: Number(playhead.toFixed(2)),
          duration: Number((orig.duration - offset).toFixed(2)),
        };
        const copy = [...prev.textClips];
        copy.splice(idx, 1, part1, part2);
        return { ...prev, textClips: copy };
      });
      setSelected({ track: 'T1', id: secondId });
      setStatusMessage(`Split T1 text overlay at ${fmtTimecode(playhead)}.`);
    }
  }, [
    selected,
    placedV1,
    placedA1,
    activeV1Placement,
    activeA1Placement,
    playhead,
    textClips,
    setPersisted,
  ]);

  const handleDeleteSelected = useCallback(() => {
    if (!selected) return;
    if (selected.track === 'V1') {
      setVideoClips((prev) => prev.filter((c) => c.id !== selected.id));
    } else if (selected.track === 'A1') {
      setAudioClips((prev) => prev.filter((c) => c.id !== selected.id));
    } else if (selected.track === 'T1') {
      setPersisted((prev) => ({
        ...prev,
        textClips: prev.textClips.filter((t) => t.id !== selected.id),
      }));
    }
    setSelected(null);
    setStatusMessage(`Removed clip from ${selected.track}.`);
  }, [selected, setPersisted]);

  const handleReorderSelected = useCallback(
    (direction: -1 | 1) => {
      if (!selected) return;
      if (selected.track === 'V1') {
        setVideoClips((prev) => {
          const idx = prev.findIndex((c) => c.id === selected.id);
          const nextIdx = idx + direction;
          if (idx === -1 || nextIdx < 0 || nextIdx >= prev.length) return prev;
          const copy = [...prev];
          const [item] = copy.splice(idx, 1);
          copy.splice(nextIdx, 0, item);
          return copy;
        });
      } else if (selected.track === 'A1') {
        setAudioClips((prev) => {
          const idx = prev.findIndex((c) => c.id === selected.id);
          const nextIdx = idx + direction;
          if (idx === -1 || nextIdx < 0 || nextIdx >= prev.length) return prev;
          const copy = [...prev];
          const [item] = copy.splice(idx, 1);
          copy.splice(nextIdx, 0, item);
          return copy;
        });
      } else if (selected.track === 'T1') {
        setPersisted((prev) => ({
          ...prev,
          textClips: prev.textClips.map((t) =>
            t.id === selected.id
              ? {
                  ...t,
                  start: Number(Math.max(0, t.start + direction * 0.5).toFixed(2)),
                }
              : t,
          ),
        }));
      }
    },
    [selected, setPersisted],
  );

  // Keyboard shortcuts: Space (play/pause), S (split), Delete/Backspace (delete clip)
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
      if (event.code === 'Space') {
        event.preventDefault();
        setIsPlaying((p) => !p);
      } else if (event.key.toLowerCase() === 's' && !event.metaKey && !event.ctrlKey) {
        event.preventDefault();
        handleSplitAtPlayhead();
      } else if (event.key === 'Delete' || event.key === 'Backspace') {
        if (selected) {
          event.preventDefault();
          handleDeleteSelected();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSplitAtPlayhead, handleDeleteSelected, selected]);

  // Scrubbing helper on the timeline ruler / lanes
  const scrubToClientX = useCallback(
    (clientX: number) => {
      const el = tracksCanvasRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const x = Math.max(0, clientX - rect.left);
      const nextTime = Math.min(totalDuration, Math.max(0, x / zoom));
      setPlayhead(Number(nextTime.toFixed(2)));
    },
    [zoom, totalDuration],
  );

  const handleRulerPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    scrubbingRef.current = true;
    setIsPlaying(false);
    e.currentTarget.setPointerCapture(e.pointerId);
    scrubToClientX(e.clientX);
  };

  const handleRulerPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!scrubbingRef.current) return;
    scrubToClientX(e.clientX);
  };

  const handleRulerPointerUp = () => {
    scrubbingRef.current = false;
  };

  // Preserved self-hosted chunked ffmpeg.wasm core loader
  const ensureFfmpegLoaded = useCallback(async (): Promise<FFmpeg> => {
    if (ffmpegRef.current && ffmpegRef.current.loaded) {
      return ffmpegRef.current;
    }

    setFfmpegStatus('loading');
    setProgress(8);
    setStatusMessage('Fetching self-hosted ffmpeg.wasm manifest…');

    const manifestRes = await fetch('/ffmpeg-core/manifest.json');
    if (!manifestRes.ok) {
      throw new Error(
        `Failed to fetch /ffmpeg-core/manifest.json (${manifestRes.status})`,
      );
    }
    const manifest = (await manifestRes.json()) as FfmpegManifest;

    setStatusMessage('Loading self-hosted ffmpeg-core.js & chunked WASM…');
    const [coreRes, ...partResponses] = await Promise.all([
      fetch(manifest.coreUrl),
      ...manifest.wasmParts.map((partUrl) => fetch(partUrl)),
    ]);

    if (!coreRes.ok) {
      throw new Error(`Failed to fetch ${manifest.coreUrl} (${coreRes.status})`);
    }
    for (const partRes of partResponses) {
      if (!partRes.ok) {
        throw new Error(`Failed to fetch WASM chunk (${partRes.status})`);
      }
    }

    setProgress(52);
    const coreText = await coreRes.text();
    const partBuffers = await Promise.all(partResponses.map((r) => r.arrayBuffer()));
    setProgress(78);

    const coreBlobUrl = URL.createObjectURL(
      new Blob([coreText], { type: 'text/javascript' }),
    );
    const wasmBlobUrl = URL.createObjectURL(
      new Blob(partBuffers, { type: 'application/wasm' }),
    );

    const ffmpeg = new FFmpeg();
    ffmpeg.on('log', ({ message }) => {
      if (message.trim()) setLastLog(message.trim());
    });
    ffmpeg.on('progress', ({ progress: p }) => {
      if (Number.isFinite(p)) {
        setProgress(Math.min(100, Math.max(0, Math.round(p * 100))));
      }
    });

    setStatusMessage('Initializing FFmpeg WebAssembly worker…');
    await ffmpeg.load({
      coreURL: coreBlobUrl,
      wasmURL: wasmBlobUrl,
    });

    URL.revokeObjectURL(coreBlobUrl);
    URL.revokeObjectURL(wasmBlobUrl);

    ffmpegRef.current = ffmpeg;
    setFfmpegStatus('ready');
    setProgress(100);
    setStatusMessage('ffmpeg.wasm loaded and ready locally.');
    return ffmpeg;
  }, []);

  // Determine which V1 clip will be exported by ffmpeg.wasm
  const exportTargetClip = useMemo(() => {
    if (selected?.track === 'V1') {
      const found = videoClips.find((c) => c.id === selected.id);
      if (found) return found;
    }
    if (activeV1Placement) return activeV1Placement.clip;
    return videoClips[0] ?? null;
  }, [selected, videoClips, activeV1Placement]);

  const handleTrimExport = async () => {
    if (!exportTargetClip) {
      setStatusMessage('Add a video clip to V1 (or generate a sample clip) to export.');
      return;
    }
    const asset = mediaBinRef.current.get(exportTargetClip.mediaId);
    if (!asset) {
      setStatusMessage('Source media asset is unavailable in memory.');
      return;
    }

    try {
      const ffmpeg = await ensureFfmpegLoaded();
      setFfmpegStatus('processing');
      setProgress(5);
      setStatusMessage(`Writing "${exportTargetClip.name}" into local FFmpeg memory…`);

      const inputExt = getFileExtension(asset.name);
      const inputFile = `input.${inputExt}`;
      const trimIn = exportTargetClip.sourceStart;
      const trimDuration = Math.max(0.2, exportTargetClip.sourceEnd - trimIn);

      let outExt = inputExt;
      let mime = asset.blob.type || 'video/mp4';
      let args: string[];

      if (exportMode === 'audio-wav') {
        outExt = 'wav';
        mime = 'audio/wav';
        args = [
          '-ss',
          trimIn.toFixed(2),
          '-i',
          inputFile,
          '-t',
          trimDuration.toFixed(2),
          '-vn',
          '-c:a',
          'pcm_s16le',
          `output.${outExt}`,
        ];
      } else if (exportMode === 'mp4-reencode') {
        outExt = 'mp4';
        mime = 'video/mp4';
        args = [
          '-ss',
          trimIn.toFixed(2),
          '-i',
          inputFile,
          '-t',
          trimDuration.toFixed(2),
          '-c:v',
          'libx264',
          '-preset',
          'ultrafast',
          '-crf',
          '24',
          '-pix_fmt',
          'yuv420p',
          ...(v1Muted ? ['-an'] : []),
          '-movflags',
          '+faststart',
          `output.${outExt}`,
        ];
      } else {
        outExt = inputExt === 'webm' ? 'webm' : 'mp4';
        mime = outExt === 'webm' ? 'video/webm' : 'video/mp4';
        args = [
          '-ss',
          trimIn.toFixed(2),
          '-i',
          inputFile,
          '-t',
          trimDuration.toFixed(2),
          ...(v1Muted ? ['-an'] : []),
          '-c',
          'copy',
          `output.${outExt}`,
        ];
      }

      const outputFile = `output.${outExt}`;
      await ffmpeg.writeFile(inputFile, await fetchFile(asset.blob));

      setStatusMessage(`Exporting "${exportTargetClip.name}" (${exportMode})…`);
      const exitCode = await ffmpeg.exec(args);
      if (exitCode !== 0) {
        throw new Error(
          `ffmpeg exited with code ${exitCode}. Try MP4 H.264 Re-encode mode.`,
        );
      }

      const outData = await ffmpeg.readFile(outputFile);
      const bytes =
        outData instanceof Uint8Array
          ? new Uint8Array(outData)
          : new TextEncoder().encode(outData);
      const outBlob = new Blob([bytes], { type: mime });

      await ffmpeg.deleteFile(inputFile).catch(() => {});
      await ffmpeg.deleteFile(outputFile).catch(() => {});

      const slug = (projectName.trim() || 'cut-export')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-');
      const finalFileName = `${slug}.${outExt}`;
      const nextUrl = URL.createObjectURL(outBlob);

      setOutputUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return nextUrl;
      });
      setOutputName(finalFileName);
      setFfmpegStatus('ready');
      setProgress(100);
      setStatusMessage(
        `Exported ${finalFileName} (${(outBlob.size / 1024).toFixed(1)} KB) locally.`,
      );

      const link = document.createElement('a');
      link.href = nextUrl;
      link.download = finalFileName;
      link.click();
    } catch (err) {
      setFfmpegStatus('error');
      setStatusMessage(
        err instanceof Error ? err.message : 'FFmpeg export failed.',
      );
    }
  };

  // Selected clip lookup for Inspector
  const selectedV1Clip =
    selected?.track === 'V1'
      ? videoClips.find((c) => c.id === selected.id) ?? null
      : null;
  const selectedA1Clip =
    selected?.track === 'A1'
      ? audioClips.find((c) => c.id === selected.id) ?? null
      : null;
  const selectedT1Clip =
    selected?.track === 'T1'
      ? textClips.find((c) => c.id === selected.id) ?? null
      : null;

  const updateSelectedMediaClip = (
    track: 'V1' | 'A1',
    id: string,
    patch: Partial<MediaClip>,
  ) => {
    const setter = track === 'V1' ? setVideoClips : setAudioClips;
    setter((prev) => prev.map((c) => (c.id === id ? { ...c, ...patch } : c)));
  };

  const updateSelectedTextClip = (id: string, patch: Partial<TextClip>) => {
    setPersisted((prev) => ({
      ...prev,
      textClips: prev.textClips.map((t) => (t.id === id ? { ...t, ...patch } : t)),
    }));
  };

  // Graduated ruler ticks
  const rulerStepSec = zoom >= 120 ? 0.5 : zoom >= 65 ? 1 : 2;
  const rulerTicks = useMemo(() => {
    const ticks: number[] = [];
    const maxSec = Math.ceil(totalDuration + 1);
    for (let t = 0; t <= maxSec; t += rulerStepSec) {
      ticks.push(Number(t.toFixed(2)));
    }
    return ticks;
  }, [totalDuration, rulerStepSec]);

  const isBusy = ffmpegStatus === 'loading' || ffmpegStatus === 'processing';

  return (
    <div className="workspace-page">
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
              ? 'ffmpeg.wasm Ready'
              : ffmpegStatus === 'loading'
                ? 'Loading WASM…'
                : ffmpegStatus === 'processing'
                  ? 'Encoding…'
                  : 'ffmpeg.wasm Standby'}
          </span>
        }
        actions={
          <>
            <input
              ref={videoInputRef}
              id="cut-file-input"
              type="file"
              accept="video/*"
              multiple
              onChange={(e) => void handleImportVideos(e)}
              style={{ display: 'none' }}
            />
            <input
              ref={audioInputRef}
              id="cut-audio-input"
              type="file"
              accept="audio/*"
              multiple
              onChange={(e) => void handleImportAudio(e)}
              style={{ display: 'none' }}
            />
            <button
              id="cut-import-btn"
              type="button"
              className="btn btn-sm"
              onClick={() => videoInputRef.current?.click()}
              disabled={isBusy}
            >
              <Upload size={14} /> Add Video
            </button>
            <button
              id="cut-import-audio-btn"
              type="button"
              className="btn btn-sm"
              onClick={() => audioInputRef.current?.click()}
              disabled={isBusy}
            >
              <Music size={14} /> Add Audio
            </button>
            <button
              id="cut-sample-btn"
              type="button"
              className="btn btn-sm"
              onClick={() => void handleGenerateSample()}
              disabled={isBusy || generatingSample}
            >
              {generatingSample ? (
                <Loader2 size={14} className="spin" />
              ) : (
                <Sparkles size={14} />
              )}
              Sample Clip
            </button>
          </>
        }
        exportId="cut-export-btn"
        exportLabel={isBusy ? 'Processing…' : 'Export Clip'}
        onExport={() => void handleTrimExport()}
        exportDisabled={!exportTargetClip || isBusy}
      />

      <div className="workspace-body">
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          {/* Hidden audio element synced to A1 clips */}
          <audio ref={audioRef} style={{ display: 'none' }} />

          {/* Preview Player + Live T1 Text Overlay */}
          <div className="preview-stage-card">
            <div className="cut-preview-frame">
              {videoClips.length > 0 ? (
                <video
                  ref={videoRef}
                  className="cut-preview-video"
                  playsInline
                  muted={v1Muted}
                />
              ) : (
                <div
                  style={{
                    padding: '24px 28px',
                    maxWidth: 430,
                    textAlign: 'center',
                    color: '#e2e8f0',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: 10,
                  }}
                >
                  <Film size={28} color="#60a5fa" />
                  <div style={{ fontWeight: 700, fontSize: '0.98rem', color: '#ffffff' }}>
                    Multi-Track Local Video Studio
                  </div>
                  <div style={{ fontSize: '0.8rem', color: '#94a3b8', lineHeight: 1.5 }}>
                    Add one or more video clips to V1, layer audio on A1, and
                    preview live T1 text overlays — exported locally with
                    self-hosted ffmpeg.wasm.
                  </div>
                  <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                    <button
                      type="button"
                      className="btn btn-accent btn-sm"
                      onClick={() => videoInputRef.current?.click()}
                    >
                      <Upload size={13} /> Import Video
                    </button>
                    <button
                      type="button"
                      className="btn btn-sm"
                      onClick={() => void handleGenerateSample()}
                      disabled={generatingSample}
                    >
                      <Sparkles size={13} /> 4s Sample Clip
                    </button>
                  </div>
                </div>
              )}

              {/* Live T1 Text Overlays */}
              {activeTextClips.length > 0 && (
                <div
                  className="cut-preview-overlay-layer"
                  aria-label="Active T1 text overlays"
                >
                  {(['top', 'center', 'bottom'] as OverlayPosition[]).map((slot) => {
                    const slotClips = activeTextClips.filter((c) => c.position === slot);
                    return (
                      <div
                        key={slot}
                        style={{
                          flex: slot === 'center' ? 1 : '0 0 auto',
                          display: 'flex',
                          flexDirection: 'column',
                          justifyContent:
                            slot === 'top'
                              ? 'flex-start'
                              : slot === 'bottom'
                                ? 'flex-end'
                                : 'center',
                          gap: 6,
                        }}
                      >
                        {slotClips.map((tClip) => (
                          <div
                            key={tClip.id}
                            className="cut-overlay-pill"
                            style={{
                              color: tClip.color,
                              background: tClip.bgColor,
                              fontSize: `${tClip.fontSize}px`,
                            }}
                          >
                            {tClip.text}
                          </div>
                        ))}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>

          {/* OpenCut-Classic Multi-Track Timeline Dock */}
          <div className="cut-timeline-dock">
            <div className="cut-timeline-toolbar">
              <div className="cut-timeline-group">
                <button
                  id="cut-jump-start-btn"
                  type="button"
                  className="btn btn-icon btn-sm"
                  title="Jump to start"
                  onClick={() => {
                    setIsPlaying(false);
                    setPlayhead(0);
                  }}
                >
                  <SkipBack size={14} />
                </button>
                <button
                  id="cut-play-btn"
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={() => {
                    if (!isPlaying && playhead >= totalDuration - 0.05) {
                      setPlayhead(0);
                    }
                    setIsPlaying((p) => !p);
                  }}
                >
                  {isPlaying ? <Pause size={13} /> : <Play size={13} />}
                  {isPlaying ? 'Pause' : 'Play'}
                </button>
                <span className="chip mono">
                  {fmtTimecode(playhead)} / {fmtTimecode(totalDuration)}
                </span>
              </div>

              <div className="cut-timeline-group">
                <button
                  id="cut-split-btn"
                  type="button"
                  className="btn btn-sm"
                  title="Split clip at playhead (S)"
                  onClick={handleSplitAtPlayhead}
                  disabled={!selected && !activeV1Placement}
                >
                  <Scissors size={13} /> Split
                </button>
                <button
                  id="cut-move-left-btn"
                  type="button"
                  className="btn btn-icon btn-sm"
                  title="Move clip earlier / reorder left"
                  onClick={() => handleReorderSelected(-1)}
                  disabled={!selected}
                >
                  <ArrowLeft size={13} />
                </button>
                <button
                  id="cut-move-right-btn"
                  type="button"
                  className="btn btn-icon btn-sm"
                  title="Move clip later / reorder right"
                  onClick={() => handleReorderSelected(1)}
                  disabled={!selected}
                >
                  <ArrowRight size={13} />
                </button>
                <button
                  id="cut-delete-btn"
                  type="button"
                  className="btn btn-icon btn-sm"
                  title="Delete selected clip (Del)"
                  onClick={handleDeleteSelected}
                  disabled={!selected}
                >
                  <Trash2 size={13} />
                </button>
                <button
                  id="cut-add-text-btn"
                  type="button"
                  className="btn btn-sm"
                  onClick={handleAddTextClip}
                >
                  <Type size={13} /> + Text
                </button>
              </div>

              <div className="cut-timeline-group">
                <button
                  id="cut-zoom-out-btn"
                  type="button"
                  className="btn btn-icon btn-sm"
                  title="Zoom out timeline"
                  onClick={() =>
                    patchPersisted({ zoom: Math.max(35, zoom - 20) })
                  }
                >
                  <ZoomOut size={13} />
                </button>
                <input
                  id="cut-zoom-slider"
                  type="range"
                  min={35}
                  max={180}
                  step={5}
                  value={zoom}
                  onChange={(e) =>
                    patchPersisted({ zoom: Number(e.target.value) })
                  }
                  className="range-input"
                  style={{ width: 84 }}
                  aria-label="Timeline zoom"
                />
                <button
                  id="cut-zoom-in-btn"
                  type="button"
                  className="btn btn-icon btn-sm"
                  title="Zoom in timeline"
                  onClick={() =>
                    patchPersisted({ zoom: Math.min(180, zoom + 20) })
                  }
                >
                  <ZoomIn size={13} />
                </button>
                <span className="mono" style={{ fontSize: '0.7rem', color: '#64748b' }}>
                  {Math.round((zoom / 90) * 100)}%
                </span>
              </div>
            </div>

            <div className="cut-timeline-viewport">
              {/* Fixed Track Headers */}
              <div className="cut-track-headers">
                <div className="cut-ruler-corner">
                  <span>Tracks</span>
                  <span className="mono">3</span>
                </div>

                <div className="cut-track-header">
                  <div className="cut-track-name">
                    <span className="cut-track-code">V1 · Video</span>
                    <span className="cut-track-sub">{videoClips.length} clips</span>
                  </div>
                  <button
                    id="cut-mute-v1-btn"
                    type="button"
                    className={`cut-track-action ${v1Muted ? 'muted' : ''}`}
                    title={v1Muted ? 'Unmute V1 audio' : 'Mute V1 audio'}
                    onClick={() => patchPersisted({ v1Muted: !v1Muted })}
                  >
                    {v1Muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
                  </button>
                </div>

                <div className="cut-track-header">
                  <div className="cut-track-name">
                    <span className="cut-track-code">A1 · Audio</span>
                    <span className="cut-track-sub">{audioClips.length} clips</span>
                  </div>
                  <button
                    id="cut-mute-a1-btn"
                    type="button"
                    className={`cut-track-action ${a1Muted ? 'muted' : ''}`}
                    title={a1Muted ? 'Unmute A1 track' : 'Mute A1 track'}
                    onClick={() => patchPersisted({ a1Muted: !a1Muted })}
                  >
                    {a1Muted ? <VolumeX size={14} /> : <Volume2 size={14} />}
                  </button>
                </div>

                <div className="cut-track-header">
                  <div className="cut-track-name">
                    <span className="cut-track-code">T1 · Text</span>
                    <span className="cut-track-sub">{textClips.length} overlays</span>
                  </div>
                  <button
                    id="cut-toggle-t1-btn"
                    type="button"
                    className={`cut-track-action ${!t1Visible ? 'muted' : ''}`}
                    title={t1Visible ? 'Hide T1 overlays' : 'Show T1 overlays'}
                    onClick={() => patchPersisted({ t1Visible: !t1Visible })}
                  >
                    {t1Visible ? <Eye size={14} /> : <EyeOff size={14} />}
                  </button>
                </div>
              </div>

              {/* Scrollable Ruler + Multi-Track Lanes + Playhead */}
              <div className="cut-tracks-scroll">
                <div
                  ref={tracksCanvasRef}
                  className="cut-tracks-canvas"
                  style={{ width: `${timelineWidthPx}px` }}
                >
                  {/* Scrubbable Time Ruler */}
                  <div
                    id="cut-time-ruler"
                    className="cut-ruler"
                    onPointerDown={handleRulerPointerDown}
                    onPointerMove={handleRulerPointerMove}
                    onPointerUp={handleRulerPointerUp}
                  >
                    {rulerTicks.map((sec) => (
                      <div
                        key={sec}
                        className="cut-ruler-tick"
                        style={{ left: `${sec * zoom}px` }}
                      >
                        {sec}s
                      </div>
                    ))}
                  </div>

                  {/* V1 Video Lane */}
                  <div
                    className={`cut-lane ${v1Muted ? 'muted-lane' : ''}`}
                    onPointerDown={(e) => {
                      if (e.target === e.currentTarget) {
                        setIsPlaying(false);
                        scrubToClientX(e.clientX);
                      }
                    }}
                  >
                    {placedV1.map((item) => {
                      const isSel =
                        selected?.track === 'V1' && selected.id === item.clip.id;
                      return (
                        <div
                          key={item.clip.id}
                          className={`cut-clip cut-clip-video ${isSel ? 'selected' : ''}`}
                          style={{
                            left: `${item.timelineStart * zoom}px`,
                            width: `${Math.max(36, item.duration * zoom - 2)}px`,
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelected({ track: 'V1', id: item.clip.id });
                          }}
                        >
                          <span className="cut-clip-label">{item.clip.name}</span>
                          <span className="cut-clip-dur">
                            {item.duration.toFixed(1)}s
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {/* A1 Audio Lane */}
                  <div
                    className={`cut-lane ${a1Muted ? 'muted-lane' : ''}`}
                    onPointerDown={(e) => {
                      if (e.target === e.currentTarget) {
                        setIsPlaying(false);
                        scrubToClientX(e.clientX);
                      }
                    }}
                  >
                    {placedA1.map((item) => {
                      const isSel =
                        selected?.track === 'A1' && selected.id === item.clip.id;
                      return (
                        <div
                          key={item.clip.id}
                          className={`cut-clip cut-clip-audio ${isSel ? 'selected' : ''}`}
                          style={{
                            left: `${item.timelineStart * zoom}px`,
                            width: `${Math.max(36, item.duration * zoom - 2)}px`,
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelected({ track: 'A1', id: item.clip.id });
                          }}
                        >
                          <span className="cut-clip-label">{item.clip.name}</span>
                          <span className="cut-clip-dur">
                            {item.duration.toFixed(1)}s
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {/* T1 Text Overlay Lane */}
                  <div
                    className={`cut-lane ${!t1Visible ? 'muted-lane' : ''}`}
                    onPointerDown={(e) => {
                      if (e.target === e.currentTarget) {
                        setIsPlaying(false);
                        scrubToClientX(e.clientX);
                      }
                    }}
                  >
                    {textClips.map((tClip) => {
                      const isSel =
                        selected?.track === 'T1' && selected.id === tClip.id;
                      return (
                        <div
                          key={tClip.id}
                          className={`cut-clip cut-clip-text ${isSel ? 'selected' : ''}`}
                          style={{
                            left: `${tClip.start * zoom}px`,
                            width: `${Math.max(44, tClip.duration * zoom - 2)}px`,
                          }}
                          onClick={(e) => {
                            e.stopPropagation();
                            setSelected({ track: 'T1', id: tClip.id });
                          }}
                        >
                          <span className="cut-clip-label">{tClip.text || 'Text'}</span>
                          <span className="cut-clip-dur">
                            {tClip.duration.toFixed(1)}s
                          </span>
                        </div>
                      );
                    })}
                  </div>

                  {/* Vertical Playhead Line */}
                  <div
                    className="cut-playhead"
                    style={{ left: `${playhead * zoom}px` }}
                  >
                    <div className="cut-playhead-handle" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Right Inspector: Selected Clip Properties + FFmpeg.wasm Export */}
        <aside className="inspector-panel" aria-label="Cut timeline inspector">
          {selectedV1Clip && (
            <section className="inspector-section">
              <h2 className="inspector-title">V1 Clip Trim · {selectedV1Clip.name}</h2>
              <label className="control-row">
                <span className="control-label-row">
                  <span>Source In</span>
                  <span className="mono">{fmtTimecode(selectedV1Clip.sourceStart)}</span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0.2, selectedV1Clip.sourceEnd - 0.2)}
                  step={0.1}
                  value={selectedV1Clip.sourceStart}
                  onChange={(e) =>
                    updateSelectedMediaClip('V1', selectedV1Clip.id, {
                      sourceStart: Number(e.target.value),
                    })
                  }
                  className="range-input"
                />
              </label>
              <label className="control-row">
                <span className="control-label-row">
                  <span>Source Out</span>
                  <span className="mono">{fmtTimecode(selectedV1Clip.sourceEnd)}</span>
                </span>
                <input
                  type="range"
                  min={Math.min(
                    selectedV1Clip.sourceDuration,
                    selectedV1Clip.sourceStart + 0.2,
                  )}
                  max={selectedV1Clip.sourceDuration}
                  step={0.1}
                  value={selectedV1Clip.sourceEnd}
                  onChange={(e) =>
                    updateSelectedMediaClip('V1', selectedV1Clip.id, {
                      sourceEnd: Number(e.target.value),
                    })
                  }
                  className="range-input"
                />
              </label>
            </section>
          )}

          {selectedA1Clip && (
            <section className="inspector-section">
              <h2 className="inspector-title">A1 Audio Clip · {selectedA1Clip.name}</h2>
              <label className="control-row">
                <span className="control-label-row">
                  <span>Source In</span>
                  <span className="mono">{fmtTimecode(selectedA1Clip.sourceStart)}</span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={Math.max(0.2, selectedA1Clip.sourceEnd - 0.2)}
                  step={0.1}
                  value={selectedA1Clip.sourceStart}
                  onChange={(e) =>
                    updateSelectedMediaClip('A1', selectedA1Clip.id, {
                      sourceStart: Number(e.target.value),
                    })
                  }
                  className="range-input"
                />
              </label>
              <label className="control-row">
                <span className="control-label-row">
                  <span>Source Out</span>
                  <span className="mono">{fmtTimecode(selectedA1Clip.sourceEnd)}</span>
                </span>
                <input
                  type="range"
                  min={Math.min(
                    selectedA1Clip.sourceDuration,
                    selectedA1Clip.sourceStart + 0.2,
                  )}
                  max={selectedA1Clip.sourceDuration}
                  step={0.1}
                  value={selectedA1Clip.sourceEnd}
                  onChange={(e) =>
                    updateSelectedMediaClip('A1', selectedA1Clip.id, {
                      sourceEnd: Number(e.target.value),
                    })
                  }
                  className="range-input"
                />
              </label>
            </section>
          )}

          {selectedT1Clip && (
            <section className="inspector-section">
              <h2 className="inspector-title">T1 Text Overlay</h2>
              <label className="control-row">
                <span className="control-label-row">Caption Text</span>
                <input
                  id="cut-t1-text-input"
                  type="text"
                  className="text-input"
                  value={selectedT1Clip.text}
                  onChange={(e) =>
                    updateSelectedTextClip(selectedT1Clip.id, {
                      text: e.target.value,
                    })
                  }
                />
              </label>

              <div className="segmented-grid" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
                {(['top', 'center', 'bottom'] as OverlayPosition[]).map((pos) => (
                  <button
                    key={pos}
                    type="button"
                    className={`btn btn-sm ${selectedT1Clip.position === pos ? 'btn-active' : ''}`}
                    onClick={() =>
                      updateSelectedTextClip(selectedT1Clip.id, { position: pos })
                    }
                  >
                    {pos[0].toUpperCase() + pos.slice(1)}
                  </button>
                ))}
              </div>

              <label className="control-row">
                <span className="control-label-row">
                  <span>Start Time</span>
                  <span className="mono">{fmtTimecode(selectedT1Clip.start)}</span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={Math.max(totalDuration, 10)}
                  step={0.1}
                  value={selectedT1Clip.start}
                  onChange={(e) =>
                    updateSelectedTextClip(selectedT1Clip.id, {
                      start: Number(e.target.value),
                    })
                  }
                  className="range-input"
                />
              </label>

              <label className="control-row">
                <span className="control-label-row">
                  <span>Duration</span>
                  <span className="mono">{selectedT1Clip.duration.toFixed(1)}s</span>
                </span>
                <input
                  type="range"
                  min={0.4}
                  max={12}
                  step={0.1}
                  value={selectedT1Clip.duration}
                  onChange={(e) =>
                    updateSelectedTextClip(selectedT1Clip.id, {
                      duration: Number(e.target.value),
                    })
                  }
                  className="range-input"
                />
              </label>

              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: '0.76rem' }}>
                  <span>Text</span>
                  <input
                    type="color"
                    value={selectedT1Clip.color}
                    onChange={(e) =>
                      updateSelectedTextClip(selectedT1Clip.id, {
                        color: e.target.value,
                      })
                    }
                  />
                </label>
                <label className="control-row" style={{ flex: 1 }}>
                  <span className="control-label-row">
                    <span>Size</span>
                    <span className="mono">{selectedT1Clip.fontSize}px</span>
                  </span>
                  <input
                    type="range"
                    min={16}
                    max={52}
                    value={selectedT1Clip.fontSize}
                    onChange={(e) =>
                      updateSelectedTextClip(selectedT1Clip.id, {
                        fontSize: Number(e.target.value),
                      })
                    }
                    className="range-input"
                  />
                </label>
              </div>
            </section>
          )}

          <section className="inspector-section">
            <h2 className="inspector-title">FFmpeg.wasm Export</h2>

            {exportTargetClip && (
              <div style={{ fontSize: '0.75rem', color: '#475569' }}>
                Target: <strong>{exportTargetClip.name}</strong>{' '}
                <span className="mono">
                  ({fmtTimecode(exportTargetClip.sourceStart)} →{' '}
                  {fmtTimecode(exportTargetClip.sourceEnd)})
                </span>
              </div>
            )}

            <select
              id="cut-export-mode"
              className="select-input"
              value={exportMode}
              onChange={(e) =>
                patchPersisted({ exportMode: e.target.value as ExportMode })
              }
            >
              <option value="copy">Fast Stream Copy (Lossless)</option>
              <option value="mp4-reencode">MP4 · H.264 Re-encode</option>
              <option value="audio-wav">Extract Audio Track (.wav)</option>
            </select>

            <button
              id="cut-preload-ffmpeg-btn"
              type="button"
              className="btn btn-sm"
              onClick={() =>
                void ensureFfmpegLoaded().catch((err) => {
                  setFfmpegStatus('error');
                  setStatusMessage(
                    err instanceof Error ? err.message : 'Load failed',
                  );
                })
              }
              disabled={isBusy || ffmpegStatus === 'ready'}
            >
              {ffmpegStatus === 'loading' ? (
                <Loader2 size={13} className="spin" />
              ) : (
                <Cpu size={13} />
              )}
              {ffmpegStatus === 'ready'
                ? 'FFmpeg Core Loaded'
                : 'Preload FFmpeg Core'}
            </button>

            {(isBusy || progress > 0) && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                <div className="control-label-row">
                  <span>Progress</span>
                  <span className="mono">{progress}%</span>
                </div>
                <div className="progress-track">
                  <div className="progress-fill" style={{ width: `${progress}%` }} />
                </div>
              </div>
            )}

            <div className="coep-callout">
              {isolated ? (
                <ShieldCheck
                  size={16}
                  color="#059669"
                  style={{ flexShrink: 0, marginTop: 2 }}
                />
              ) : (
                <ShieldAlert
                  size={16}
                  color="#b45309"
                  style={{ flexShrink: 0, marginTop: 2 }}
                />
              )}
              <div>{statusMessage}</div>
            </div>

            {lastLog && (
              <div
                className="mono"
                style={{
                  fontSize: '0.68rem',
                  color: '#64748b',
                  background: 'rgba(15, 23, 42, 0.04)',
                  padding: '6px 8px',
                  borderRadius: 8,
                  wordBreak: 'break-word',
                }}
              >
                {lastLog}
              </div>
            )}

            {outputUrl && (
              <div
                className="coep-callout"
                style={{
                  background: 'var(--success-bg)',
                  borderColor: 'var(--success-border)',
                  color: 'var(--success-ink)',
                  flexDirection: 'column',
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: 6,
                    fontWeight: 700,
                  }}
                >
                  <CheckCircle2 size={15} /> Trimmed clip ready
                </div>
                <a
                  href={outputUrl}
                  download={outputName}
                  className="btn btn-sm btn-primary"
                  style={{ width: '100%' }}
                >
                  <Download size={13} /> Download {outputName}
                </a>
              </div>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
