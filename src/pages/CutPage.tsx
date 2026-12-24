import {
  useEffect,
  useRef,
  useState,
  useCallback,
  useMemo,
  type ChangeEvent,
  type DragEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import type { FFmpeg } from '@ffmpeg/ffmpeg';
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
  ZoomIn,
  ZoomOut,
  Type,
  Music,
  Eye,
  EyeOff,
  SkipBack,
  SkipForward,
  Undo2,
  Redo2,
  Magnet,
  Plus,
  Image as ImageIcon,
  FolderOpen,
  SlidersHorizontal,
  Copy,
  RotateCcw,
} from 'lucide-react';
import { EditorToolbar } from '../components/EditorToolbar';
import { useStudioProject } from '../utils/projectStore';
import {
  type AudioClip,
  type CutPersistedState,
  type ExportMode,
  type MediaAsset,
  type OverlayPosition,
  type TextClip,
  type TimelineSnapshot,
  type TrackId,
  type VideoClip,
  computeFadeMultiplier,
  fmtTimecode,
  makeId,
} from '../cut/types';
import {
  createMediaAssetFromBlob,
  generateSampleAudioBlob,
  generateSampleVideoBlob,
} from '../cut/mediaUtils';
import {
  exportSingleClipStreamCopy,
  exportTimelineSequenceMp4,
  loadSelfHostedFfmpeg,
} from '../cut/ffmpegExport';

type BinTab = 'media' | 'text' | 'audio';
type InspectorTab = 'clip' | 'export';

interface ClipDragSession {
  track: TrackId;
  clipId: string;
  mode: 'move' | 'trim-left' | 'trim-right';
  startClientX: number;
  origStart: number;
  origDuration: number;
  origSourceStart: number;
  sourceDuration: number;
  speed: number;
  isImage: boolean;
  snapshotBefore: TimelineSnapshot;
  moved: boolean;
}

const DEFAULT_T1_CLIPS: TextClip[] = [
  {
    id: 't1-intro',
    track: 'T1',
    text: 'Gleedwave Cut',
    start: 0.4,
    duration: 2.8,
    color: '#ffffff',
    bgColor: 'rgba(15, 23, 42, 0.78)',
    fontSize: 28,
    position: 'bottom',
    opacity: 1,
    fadeIn: 0.25,
    fadeOut: 0.25,
  },
];

const DEFAULT_PERSISTED_STATE: CutPersistedState = {
  exportMode: 'sequence-mp4',
  burnTextOverlays: true,
  zoom: 95,
  snapEnabled: true,
  v1Muted: false,
  a1Muted: false,
  t1Visible: true,
  t1Clips: DEFAULT_T1_CLIPS,
};

const TEXT_PRESETS: {
  label: string;
  desc: string;
  template: Omit<TextClip, 'id' | 'track' | 'start'>;
}[] = [
  {
    label: 'Lower Third',
    desc: 'Bottom pill caption with soft fade',
    template: {
      text: 'Speaker · Gleedwave Studio',
      duration: 3,
      color: '#ffffff',
      bgColor: 'rgba(15, 23, 42, 0.8)',
      fontSize: 24,
      position: 'bottom',
      opacity: 1,
      fadeIn: 0.25,
      fadeOut: 0.25,
    },
  },
  {
    label: 'Bold Headline',
    desc: 'Centered title card',
    template: {
      text: 'Introducing Studio Cut',
      duration: 2.8,
      color: '#ffffff',
      bgColor: 'rgba(37, 99, 235, 0.88)',
      fontSize: 34,
      position: 'center',
      opacity: 1,
      fadeIn: 0.3,
      fadeOut: 0.3,
    },
  },
  {
    label: 'Top Tagline',
    desc: 'Compact chapter badge at top',
    template: {
      text: 'CHAPTER 01 · OVERVIEW',
      duration: 3.2,
      color: '#e0f2fe',
      bgColor: 'rgba(15, 23, 42, 0.72)',
      fontSize: 18,
      position: 'top',
      opacity: 0.95,
      fadeIn: 0.2,
      fadeOut: 0.2,
    },
  },
  {
    label: 'Clean Subtitle',
    desc: 'Subtle dark backdrop subtitle',
    template: {
      text: 'Edited 100% locally in WebAssembly',
      duration: 3.5,
      color: '#f8fafc',
      bgColor: 'rgba(2, 6, 23, 0.62)',
      fontSize: 22,
      position: 'bottom',
      opacity: 1,
      fadeIn: 0.15,
      fadeOut: 0.15,
    },
  },
];

function clipKey(track: TrackId, id: string): string {
  return `${track}:${id}`;
}

export default function CutPage() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const mediaInputRef = useRef<HTMLInputElement | null>(null);
  const tracksCanvasRef = useRef<HTMLDivElement | null>(null);
  const ffmpegRef = useRef<FFmpeg | null>(null);
  const mediaBinMapRef = useRef<Map<string, MediaAsset>>(new Map());
  const sampleVideoCountRef = useRef(0);
  const scrubbingRef = useRef(false);
  const clipDragRef = useRef<ClipDragSession | null>(null);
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
    defaultName: 'OpenCut Multi-Track Edit',
    initialData: DEFAULT_PERSISTED_STATE,
    getSummary: (s) => `${s.t1Clips.length} T1 · ${s.exportMode}`,
  });

  const [binTab, setBinTab] = useState<BinTab>('media');
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>('clip');
  const [dropZoneActive, setDropZoneActive] = useState(false);

  const [mediaBin, setMediaBin] = useState<MediaAsset[]>([]);
  const [v1Clips, setV1Clips] = useState<VideoClip[]>([]);
  const [a1Clips, setA1Clips] = useState<AudioClip[]>([]);
  const [selectedKeys, setSelectedKeys] = useState<string[]>([
    clipKey('T1', DEFAULT_T1_CLIPS[0].id),
  ]);

  const [past, setPast] = useState<TimelineSnapshot[]>([]);
  const [future, setFuture] = useState<TimelineSnapshot[]>([]);

  const [playhead, setPlayhead] = useState(0);
  const [isPlaying, setIsPlaying] = useState(false);
  const [snapGuideTime, setSnapGuideTime] = useState<number | null>(null);

  const [importingMedia, setImportingMedia] = useState(false);
  const [generatingSample, setGeneratingSample] = useState(false);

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

  const {
    exportMode,
    burnTextOverlays,
    zoom,
    snapEnabled,
    v1Muted,
    a1Muted,
    t1Visible,
    t1Clips,
  } = persisted;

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
    const map = mediaBinMapRef.current;
    return () => {
      map.forEach((asset) => URL.revokeObjectURL(asset.url));
      map.clear();
    };
  }, []);

  useEffect(() => {
    return () => {
      if (outputUrl) URL.revokeObjectURL(outputUrl);
    };
  }, [outputUrl]);

  const currentSnapshot = useCallback(
    (): TimelineSnapshot => ({
      v1Clips,
      a1Clips,
      t1Clips,
    }),
    [v1Clips, a1Clips, t1Clips],
  );

  const pushHistorySnapshot = useCallback((snap: TimelineSnapshot) => {
    setPast((prev) => [...prev.slice(-39), snap]);
    setFuture([]);
  }, []);

  const applySnapshot = useCallback(
    (snap: TimelineSnapshot) => {
      setV1Clips(snap.v1Clips);
      setA1Clips(snap.a1Clips);
      patchPersisted({ t1Clips: snap.t1Clips });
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
    const maxV1 = v1Clips.reduce((m, c) => Math.max(m, c.start + c.duration), 0);
    const maxA1 = a1Clips.reduce((m, c) => Math.max(m, c.start + c.duration), 0);
    const maxT1 = t1Clips.reduce((m, c) => Math.max(m, c.start + c.duration), 0);
    return Math.max(8, Number(Math.max(maxV1, maxA1, maxT1).toFixed(2)));
  }, [v1Clips, a1Clips, t1Clips]);

  const timelineWidthPx = Math.max(680, Math.ceil((totalDuration + 2) * zoom));

  const activeV1Clip = useMemo(() => {
    return (
      v1Clips.find(
        (c) => playhead >= c.start && playhead < c.start + c.duration,
      ) ?? null
    );
  }, [v1Clips, playhead]);

  const activeA1Clip = useMemo(() => {
    return (
      a1Clips.find(
        (c) => playhead >= c.start && playhead < c.start + c.duration,
      ) ?? null
    );
  }, [a1Clips, playhead]);

  const activeT1Clips = useMemo(() => {
    if (!t1Visible) return [];
    return t1Clips.filter(
      (c) => playhead >= c.start && playhead <= c.start + c.duration,
    );
  }, [t1Visible, t1Clips, playhead]);

  const mediaBinById = useMemo(
    () => new Map(mediaBin.map((asset) => [asset.id, asset])),
    [mediaBin],
  );

  const activeV1Asset = activeV1Clip
    ? mediaBinById.get(activeV1Clip.mediaId) ?? null
    : null;

  // Live visual filter & opacity envelope for the active V1 clip
  const activeV1VisualStyle = useMemo(() => {
    if (!activeV1Clip) return undefined;
    const localTime = Math.max(0, playhead - activeV1Clip.start);
    const fade = computeFadeMultiplier(
      localTime,
      activeV1Clip.duration,
      activeV1Clip.fadeIn,
      activeV1Clip.fadeOut,
    );
    return {
      opacity: Math.max(0, Math.min(1, activeV1Clip.opacity * fade)),
      filter: `brightness(${activeV1Clip.brightness}%) contrast(${activeV1Clip.contrast}%) saturate(${activeV1Clip.saturate}%)`,
    };
  }, [activeV1Clip, playhead]);

  // Sync <video> and <audio> elements with playhead, speed, volume, fades, and mute
  useEffect(() => {
    const video = videoRef.current;
    if (video) {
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
        video.muted = v1Muted;
        video.volume = Math.max(0, Math.min(1, activeV1Clip.volume * fade));
        video.playbackRate = activeV1Clip.speed;

        const targetSrc = Math.min(
          activeV1Clip.sourceDuration,
          activeV1Clip.sourceStart + localTime * activeV1Clip.speed,
        );
        if (Math.abs(video.currentTime - targetSrc) > 0.18) {
          try {
            video.currentTime = targetSrc;
          } catch {
            // Ignore seek while metadata is loading.
          }
        }
        if (isPlaying && video.paused) {
          void video.play().catch(() => {});
        } else if (!isPlaying && !video.paused) {
          video.pause();
        }
      } else if (!video.paused) {
        video.pause();
      }
    }

    const audio = audioRef.current;
    if (audio) {
      if (activeA1Clip) {
        const asset = mediaBinMapRef.current.get(activeA1Clip.mediaId);
        if (asset) {
          if (activeAudioUrlRef.current !== asset.url) {
            activeAudioUrlRef.current = asset.url;
            audio.src = asset.url;
          }
          const localTime = Math.max(0, playhead - activeA1Clip.start);
          const fade = computeFadeMultiplier(
            localTime,
            activeA1Clip.duration,
            activeA1Clip.fadeIn,
            activeA1Clip.fadeOut,
          );
          audio.muted = a1Muted;
          audio.volume = Math.max(0, Math.min(1, activeA1Clip.volume * fade));
          audio.playbackRate = activeA1Clip.speed;

          const targetSrc = Math.min(
            activeA1Clip.sourceDuration,
            activeA1Clip.sourceStart + localTime * activeA1Clip.speed,
          );
          if (Math.abs(audio.currentTime - targetSrc) > 0.2) {
            try {
              audio.currentTime = targetSrc;
            } catch {
              // Ignore seek while loading.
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
  }, [activeV1Clip, activeV1Asset, activeA1Clip, playhead, isPlaying, v1Muted, a1Muted]);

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

  // Add asset to timeline (appending at end of track or at an explicit drop timestamp)
  const addAssetToTimeline = useCallback(
    (asset: MediaAsset, explicitStart?: number) => {
      pushHistorySnapshot(currentSnapshot());

      if (asset.kind === 'audio') {
        const endOfA1 = a1Clips.reduce(
          (m, c) => Math.max(m, c.start + c.duration),
          0,
        );
        const start =
          explicitStart !== undefined
            ? Number(Math.max(0, explicitStart).toFixed(2))
            : Number(endOfA1.toFixed(2));
        const clip: AudioClip = {
          id: makeId('a1'),
          track: 'A1',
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
        setA1Clips((prev) => [...prev, clip]);
        setSelectedKeys([clipKey('A1', clip.id)]);
        setInspectorTab('clip');
        setStatusMessage(`Added "${asset.name}" to A1 at ${fmtTimecode(start)}.`);
        return;
      }

      const endOfV1 = v1Clips.reduce(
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
        volume: 1,
        opacity: 1,
        fadeIn: 0,
        fadeOut: 0,
        brightness: 100,
        contrast: 100,
        saturate: 100,
      };
      setV1Clips((prev) => [...prev, clip]);
      setSelectedKeys([clipKey('V1', clip.id)]);
      setInspectorTab('clip');
      setStatusMessage(`Added "${asset.name}" to V1 at ${fmtTimecode(start)}.`);
    },
    [a1Clips, v1Clips, currentSnapshot, pushHistorySnapshot],
  );

  const registerFilesToBin = useCallback(
    async (files: File[], autoAddFirstToTimeline = true) => {
      if (files.length === 0) return;
      setImportingMedia(true);
      try {
        let addedCount = 0;
        for (const file of files) {
          setStatusMessage(`Extracting thumbnails / waveform for ${file.name}…`);
          const asset = await createMediaAssetFromBlob(file, file.name);
          mediaBinMapRef.current.set(asset.id, asset);
          setMediaBin((prev) => [asset, ...prev]);
          if (autoAddFirstToTimeline) {
            addAssetToTimeline(asset);
          }
          addedCount += 1;
        }
        setStatusMessage(`Imported ${addedCount} asset${addedCount === 1 ? '' : 's'} into Media Bin.`);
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

  const handleDropZoneDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDropZoneActive(false);
    const files = Array.from(e.dataTransfer.files ?? []);
    if (files.length > 0) {
      void registerFilesToBin(files, false);
    }
  };

  const handleGenerateSampleVideo = async () => {
    try {
      setGeneratingSample(true);
      sampleVideoCountRef.current += 1;
      const idx = sampleVideoCountRef.current;
      setStatusMessage(`Generating 4s procedural WebM sample #${idx}…`);
      const blob = await generateSampleVideoBlob(idx);
      const asset = await createMediaAssetFromBlob(
        blob,
        `sample-clip-${idx}.webm`,
        'video',
      );
      mediaBinMapRef.current.set(asset.id, asset);
      setMediaBin((prev) => [asset, ...prev]);
      addAssetToTimeline(asset);
    } catch (err) {
      setStatusMessage(
        err instanceof Error ? err.message : 'Unable to generate sample clip.',
      );
    } finally {
      setGeneratingSample(false);
    }
  };

  const handleGenerateSampleAudio = async () => {
    try {
      setGeneratingSample(true);
      setStatusMessage('Synthesizing 5s stereo audio track & waveform…');
      const blob = generateSampleAudioBlob();
      const asset = await createMediaAssetFromBlob(
        blob,
        'studio-synth-bed.wav',
        'audio',
      );
      mediaBinMapRef.current.set(asset.id, asset);
      setMediaBin((prev) => [asset, ...prev]);
      addAssetToTimeline(asset);
    } finally {
      setGeneratingSample(false);
    }
  };

  const handleAddTextPreset = (
    template: Omit<TextClip, 'id' | 'track' | 'start'>,
  ) => {
    pushHistorySnapshot(currentSnapshot());
    const clip: TextClip = {
      ...template,
      id: makeId('t1'),
      track: 'T1',
      start: Number(Math.max(0, playhead).toFixed(2)),
    };
    patchPersisted({
      t1Visible: true,
      t1Clips: [...t1Clips, clip],
    });
    setSelectedKeys([clipKey('T1', clip.id)]);
    setInspectorTab('clip');
    setStatusMessage(`Added "${clip.text}" to T1 at ${fmtTimecode(clip.start)}.`);
  };

  // Multi-select Split at Playhead (`S`)
  const handleSplitAtPlayhead = useCallback(() => {
    const minSlice = 0.2;
    const targets = new Set(selectedKeys);
    const hasSelection = targets.size > 0;
    let didSplit = false;

    const nextV1: VideoClip[] = [];
    for (const c of v1Clips) {
      const eligible = hasSelection
        ? targets.has(clipKey('V1', c.id))
        : playhead > c.start + minSlice && playhead < c.start + c.duration - minSlice;
      const offset = playhead - c.start;
      if (eligible && offset > minSlice && offset < c.duration - minSlice) {
        didSplit = true;
        const leftDur = Number(offset.toFixed(2));
        const rightDur = Number((c.duration - leftDur).toFixed(2));
        nextV1.push({ ...c, duration: leftDur });
        nextV1.push({
          ...c,
          id: makeId('v1'),
          name: `${c.name} (2)`,
          start: Number(playhead.toFixed(2)),
          duration: rightDur,
          sourceStart:
            c.kind === 'video'
              ? Number((c.sourceStart + leftDur * c.speed).toFixed(2))
              : c.sourceStart,
        });
      } else {
        nextV1.push(c);
      }
    }

    const nextA1: AudioClip[] = [];
    for (const c of a1Clips) {
      const eligible = hasSelection
        ? targets.has(clipKey('A1', c.id))
        : playhead > c.start + minSlice && playhead < c.start + c.duration - minSlice;
      const offset = playhead - c.start;
      if (eligible && offset > minSlice && offset < c.duration - minSlice) {
        didSplit = true;
        const leftDur = Number(offset.toFixed(2));
        const rightDur = Number((c.duration - leftDur).toFixed(2));
        nextA1.push({ ...c, duration: leftDur });
        nextA1.push({
          ...c,
          id: makeId('a1'),
          name: `${c.name} (2)`,
          start: Number(playhead.toFixed(2)),
          duration: rightDur,
          sourceStart: Number((c.sourceStart + leftDur * c.speed).toFixed(2)),
        });
      } else {
        nextA1.push(c);
      }
    }

    const nextT1: TextClip[] = [];
    for (const c of t1Clips) {
      const eligible = hasSelection
        ? targets.has(clipKey('T1', c.id))
        : playhead > c.start + minSlice && playhead < c.start + c.duration - minSlice;
      const offset = playhead - c.start;
      if (eligible && offset > minSlice && offset < c.duration - minSlice) {
        didSplit = true;
        const leftDur = Number(offset.toFixed(2));
        const rightDur = Number((c.duration - leftDur).toFixed(2));
        nextT1.push({ ...c, duration: leftDur });
        nextT1.push({
          ...c,
          id: makeId('t1'),
          start: Number(playhead.toFixed(2)),
          duration: rightDur,
        });
      } else {
        nextT1.push(c);
      }
    }

    if (!didSplit) {
      setStatusMessage('Position the playhead inside a selected clip to split.');
      return;
    }

    pushHistorySnapshot(currentSnapshot());
    setV1Clips(nextV1);
    setA1Clips(nextA1);
    patchPersisted({ t1Clips: nextT1 });
    setStatusMessage(`Split clip(s) at ${fmtTimecode(playhead)}.`);
  }, [
    selectedKeys,
    v1Clips,
    a1Clips,
    t1Clips,
    playhead,
    currentSnapshot,
    pushHistorySnapshot,
    patchPersisted,
  ]);

  // Multi-select Delete
  const handleDeleteSelected = useCallback(() => {
    if (selectedKeys.length === 0) return;
    const toDelete = new Set(selectedKeys);
    pushHistorySnapshot(currentSnapshot());
    setV1Clips((prev) => prev.filter((c) => !toDelete.has(clipKey('V1', c.id))));
    setA1Clips((prev) => prev.filter((c) => !toDelete.has(clipKey('A1', c.id))));
    patchPersisted({
      t1Clips: t1Clips.filter((c) => !toDelete.has(clipKey('T1', c.id))),
    });
    setSelectedKeys([]);
    setStatusMessage(`Deleted ${toDelete.size} clip${toDelete.size === 1 ? '' : 's'}.`);
  }, [selectedKeys, t1Clips, currentSnapshot, pushHistorySnapshot, patchPersisted]);

  const handleDuplicateSelected = useCallback(() => {
    if (selectedKeys.length !== 1) return;
    const [onlyKey] = selectedKeys;
    const [track, id] = onlyKey.split(':') as [TrackId, string];
    pushHistorySnapshot(currentSnapshot());

    if (track === 'V1') {
      const orig = v1Clips.find((c) => c.id === id);
      if (!orig) return;
      const copy: VideoClip = {
        ...orig,
        id: makeId('v1'),
        name: `${orig.name} Copy`,
        start: Number((orig.start + orig.duration).toFixed(2)),
      };
      setV1Clips((prev) => [...prev, copy]);
      setSelectedKeys([clipKey('V1', copy.id)]);
    } else if (track === 'A1') {
      const orig = a1Clips.find((c) => c.id === id);
      if (!orig) return;
      const copy: AudioClip = {
        ...orig,
        id: makeId('a1'),
        name: `${orig.name} Copy`,
        start: Number((orig.start + orig.duration).toFixed(2)),
      };
      setA1Clips((prev) => [...prev, copy]);
      setSelectedKeys([clipKey('A1', copy.id)]);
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
    t1Clips,
    currentSnapshot,
    pushHistorySnapshot,
    patchPersisted,
  ]);

  // Global NLE keyboard shortcuts: Space, S, Delete/Backspace, Cmd/Ctrl+Z, Cmd/Ctrl+Shift+Z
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

      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) handleRedo();
        else handleUndo();
        return;
      }

      if (event.code === 'Space') {
        event.preventDefault();
        setIsPlaying((p) => !p);
      } else if (event.key.toLowerCase() === 's' && !event.metaKey && !event.ctrlKey) {
        event.preventDefault();
        handleSplitAtPlayhead();
      } else if (event.key === 'Delete' || event.key === 'Backspace') {
        if (selectedKeys.length > 0) {
          event.preventDefault();
          handleDeleteSelected();
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleUndo, handleRedo, handleSplitAtPlayhead, handleDeleteSelected, selectedKeys]);

  // Snap candidates for magnetic dragging & trimming
  const getSnapPoints = useCallback(
    (excludeId: string): number[] => {
      const points = [0, playhead];
      for (const c of v1Clips) {
        if (c.id !== excludeId) points.push(c.start, c.start + c.duration);
      }
      for (const c of a1Clips) {
        if (c.id !== excludeId) points.push(c.start, c.start + c.duration);
      }
      for (const c of t1Clips) {
        if (c.id !== excludeId) points.push(c.start, c.start + c.duration);
      }
      return points;
    },
    [playhead, v1Clips, a1Clips, t1Clips],
  );

  const applySnap = useCallback(
    (rawTime: number, excludeId: string): number => {
      if (!snapEnabled) {
        setSnapGuideTime(null);
        return Math.max(0, rawTime);
      }
      const thresholdSec = 10 / zoom;
      let best = rawTime;
      let bestDist = thresholdSec;
      let snappedTo: number | null = null;

      for (const pt of getSnapPoints(excludeId)) {
        const dist = Math.abs(rawTime - pt);
        if (dist < bestDist) {
          bestDist = dist;
          best = pt;
          snappedTo = pt;
        }
      }
      setSnapGuideTime(snappedTo);
      return Math.max(0, Number(best.toFixed(2)));
    },
    [snapEnabled, zoom, getSnapPoints],
  );

  // Direct pointer drag (reposition + left/right edge trim) on timeline clips
  const handleClipPointerDown = (
    e: ReactPointerEvent<HTMLElement>,
    track: TrackId,
    clipId: string,
    mode: 'move' | 'trim-left' | 'trim-right',
  ) => {
    e.stopPropagation();
    const key = clipKey(track, clipId);

    if (e.shiftKey || e.metaKey || e.ctrlKey) {
      setSelectedKeys((prev) =>
        prev.includes(key) ? prev.filter((k) => k !== key) : [...prev, key],
      );
      if (mode === 'move') return;
    } else if (!selectedKeys.includes(key)) {
      setSelectedKeys([key]);
    }
    setInspectorTab('clip');

    const vClip = track === 'V1' ? v1Clips.find((c) => c.id === clipId) : null;
    const aClip = track === 'A1' ? a1Clips.find((c) => c.id === clipId) : null;
    const tClip = track === 'T1' ? t1Clips.find((c) => c.id === clipId) : null;
    const target = vClip ?? aClip ?? tClip;
    if (!target) return;

    e.currentTarget.setPointerCapture(e.pointerId);
    clipDragRef.current = {
      track,
      clipId,
      mode,
      startClientX: e.clientX,
      origStart: target.start,
      origDuration: target.duration,
      origSourceStart: vClip?.sourceStart ?? aClip?.sourceStart ?? 0,
      sourceDuration: vClip?.sourceDuration ?? aClip?.sourceDuration ?? 60,
      speed: vClip?.speed ?? aClip?.speed ?? 1,
      isImage: vClip?.kind === 'image',
      snapshotBefore: currentSnapshot(),
      moved: false,
    };
  };

  const handleClipPointerMove = (e: ReactPointerEvent<HTMLElement>) => {
    const drag = clipDragRef.current;
    if (!drag) return;
    const deltaSec = (e.clientX - drag.startClientX) / zoom;
    if (Math.abs(deltaSec) > 0.02) {
      drag.moved = true;
    }

    const minDur = 0.25;

    if (drag.mode === 'move') {
      const nextStart = applySnap(drag.origStart + deltaSec, drag.clipId);
      if (drag.track === 'V1') {
        setV1Clips((prev) =>
          prev.map((c) => (c.id === drag.clipId ? { ...c, start: nextStart } : c)),
        );
      } else if (drag.track === 'A1') {
        setA1Clips((prev) =>
          prev.map((c) => (c.id === drag.clipId ? { ...c, start: nextStart } : c)),
        );
      } else {
        patchPersisted({
          t1Clips: t1Clips.map((c) =>
            c.id === drag.clipId ? { ...c, start: nextStart } : c,
          ),
        });
      }
      return;
    }

    if (drag.mode === 'trim-left') {
      const origEnd = drag.origStart + drag.origDuration;
      let nextStart = applySnap(drag.origStart + deltaSec, drag.clipId);
      nextStart = Math.min(origEnd - minDur, Math.max(0, nextStart));

      if (drag.track === 'V1' || drag.track === 'A1') {
        const appliedDelta = nextStart - drag.origStart;
        if (!drag.isImage) {
          const minDelta = -(drag.origSourceStart / drag.speed);
          const clampedDelta = Math.max(minDelta, appliedDelta);
          nextStart = Number((drag.origStart + clampedDelta).toFixed(2));
          const nextDur = Number(Math.max(minDur, origEnd - nextStart).toFixed(2));
          const nextSrcStart = Number(
            Math.max(0, drag.origSourceStart + clampedDelta * drag.speed).toFixed(2),
          );
          if (drag.track === 'V1') {
            setV1Clips((prev) =>
              prev.map((c) =>
                c.id === drag.clipId
                  ? { ...c, start: nextStart, duration: nextDur, sourceStart: nextSrcStart }
                  : c,
              ),
            );
          } else {
            setA1Clips((prev) =>
              prev.map((c) =>
                c.id === drag.clipId
                  ? { ...c, start: nextStart, duration: nextDur, sourceStart: nextSrcStart }
                  : c,
              ),
            );
          }
        } else {
          const nextDur = Number(Math.max(minDur, origEnd - nextStart).toFixed(2));
          setV1Clips((prev) =>
            prev.map((c) =>
              c.id === drag.clipId
                ? { ...c, start: Number(nextStart.toFixed(2)), duration: nextDur }
                : c,
            ),
          );
        }
      } else {
        const nextDur = Number(Math.max(minDur, origEnd - nextStart).toFixed(2));
        patchPersisted({
          t1Clips: t1Clips.map((c) =>
            c.id === drag.clipId
              ? { ...c, start: Number(nextStart.toFixed(2)), duration: nextDur }
              : c,
          ),
        });
      }
      return;
    }

    // trim-right
    const rawEnd = drag.origStart + drag.origDuration + deltaSec;
    const snappedEnd = applySnap(rawEnd, drag.clipId);
    let nextDur = Math.max(minDur, snappedEnd - drag.origStart);

    if ((drag.track === 'V1' || drag.track === 'A1') && !drag.isImage) {
      const maxDur = (drag.sourceDuration - drag.origSourceStart) / drag.speed;
      nextDur = Math.min(Math.max(minDur, maxDur), nextDur);
    }

    const roundedDur = Number(nextDur.toFixed(2));
    if (drag.track === 'V1') {
      setV1Clips((prev) =>
        prev.map((c) => (c.id === drag.clipId ? { ...c, duration: roundedDur } : c)),
      );
    } else if (drag.track === 'A1') {
      setA1Clips((prev) =>
        prev.map((c) => (c.id === drag.clipId ? { ...c, duration: roundedDur } : c)),
      );
    } else {
      patchPersisted({
        t1Clips: t1Clips.map((c) =>
          c.id === drag.clipId ? { ...c, duration: roundedDur } : c,
        ),
      });
    }
  };

  const handleClipPointerUp = () => {
    const drag = clipDragRef.current;
    if (drag && drag.moved) {
      pushHistorySnapshot(drag.snapshotBefore);
    }
    clipDragRef.current = null;
    setSnapGuideTime(null);
  };

  // Ruler scrubbing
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

  // Drop a Media Bin item directly onto a timeline lane at exact drop timestamp
  const handleLaneDrop = (e: DragEvent<HTMLDivElement>, targetTrack: 'V1' | 'A1') => {
    e.preventDefault();
    const assetId = e.dataTransfer.getData('text/gleedwave-asset-id');
    if (!assetId) return;
    const asset = mediaBinMapRef.current.get(assetId);
    if (!asset) return;
    if (targetTrack === 'A1' && asset.kind !== 'audio') return;
    if (targetTrack === 'V1' && asset.kind === 'audio') return;

    const el = tracksCanvasRef.current;
    const rect = el?.getBoundingClientRect();
    const dropSec = rect ? Math.max(0, (e.clientX - rect.left) / zoom) : playhead;
    addAssetToTimeline(asset, dropSec);
  };

  // FFmpeg.wasm core loader + True Multi-Clip MP4 Export
  const ensureFfmpegLoaded = useCallback(async (): Promise<FFmpeg> => {
    if (ffmpegRef.current && ffmpegRef.current.loaded) {
      return ffmpegRef.current;
    }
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

  const handleExport = async () => {
    if (v1Clips.length === 0) {
      setInspectorTab('export');
      setStatusMessage('Add at least one video or image clip to V1 to export.');
      return;
    }

    setInspectorTab('export');
    try {
      const ffmpeg = await ensureFfmpegLoaded();
      setFfmpegStatus('processing');
      setProgress(8);

      let outBlob: Blob;
      let ext = 'mp4';

      if (exportMode === 'single-copy') {
        const singleClip =
          (selectedKeys.length === 1 && selectedKeys[0].startsWith('V1:')
            ? v1Clips.find((c) => clipKey('V1', c.id) === selectedKeys[0])
            : null) ??
          activeV1Clip ??
          v1Clips[0];
        if (!singleClip || singleClip.kind === 'image') {
          throw new Error(
            'Stream Copy requires a video clip. Use Multi-Clip Sequence MP4 for images.',
          );
        }
        const asset = mediaBinMapRef.current.get(singleClip.mediaId);
        if (!asset) throw new Error('Source video asset not found in memory.');
        const res = await exportSingleClipStreamCopy(
          ffmpeg,
          singleClip,
          asset,
          v1Muted,
          setStatusMessage,
        );
        outBlob = res.blob;
        ext = res.ext;
      } else {
        outBlob = await exportTimelineSequenceMp4({
          ffmpeg,
          mediaBin: mediaBinMapRef.current,
          v1Clips,
          a1Clips,
          t1Clips,
          v1Muted,
          a1Muted,
          t1Visible,
          burnTextOverlays,
          onStatus: setStatusMessage,
          onProgress: setProgress,
        });
        ext = 'mp4';
      }

      const slug = (projectName.trim() || 'gleedwave-cut')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-');
      const fileName = `${slug}.${ext}`;
      const nextUrl = URL.createObjectURL(outBlob);

      setOutputUrl((prev) => {
        if (prev) URL.revokeObjectURL(prev);
        return nextUrl;
      });
      setOutputName(fileName);
      setFfmpegStatus('ready');
      setProgress(100);
      setStatusMessage(
        `Exported ${fileName} (${(outBlob.size / 1024).toFixed(1)} KB) locally.`,
      );

      const link = document.createElement('a');
      link.href = nextUrl;
      link.download = fileName;
      link.click();
    } catch (err) {
      setFfmpegStatus('error');
      setStatusMessage(
        err instanceof Error ? err.message : 'FFmpeg export failed.',
      );
    }
  };

  // Single selected clip lookup for Inspector
  const singleSelectedKey = selectedKeys.length === 1 ? selectedKeys[0] : null;
  const selectedV1 =
    singleSelectedKey?.startsWith('V1:')
      ? v1Clips.find((c) => clipKey('V1', c.id) === singleSelectedKey) ?? null
      : null;
  const selectedA1 =
    singleSelectedKey?.startsWith('A1:')
      ? a1Clips.find((c) => clipKey('A1', c.id) === singleSelectedKey) ?? null
      : null;
  const selectedT1 =
    singleSelectedKey?.startsWith('T1:')
      ? t1Clips.find((c) => clipKey('T1', c.id) === singleSelectedKey) ?? null
      : null;

  const patchV1Clip = (id: string, patch: Partial<VideoClip>, record = false) => {
    if (record) pushHistorySnapshot(currentSnapshot());
    setV1Clips((prev) =>
      prev.map((c) => {
        if (c.id !== id) return c;
        const next = { ...c, ...patch };
        // Keep duration coherent with available source length when speed changes on video
        if (patch.speed !== undefined && c.kind === 'video') {
          const remainingSource = Math.max(0.2, c.sourceDuration - c.sourceStart);
          next.duration = Number(
            Math.max(0.25, remainingSource / patch.speed).toFixed(2),
          );
        }
        return next;
      }),
    );
  };

  const patchA1Clip = (id: string, patch: Partial<AudioClip>, record = false) => {
    if (record) pushHistorySnapshot(currentSnapshot());
    setA1Clips((prev) =>
      prev.map((c) => {
        if (c.id !== id) return c;
        const next = { ...c, ...patch };
        if (patch.speed !== undefined) {
          const remainingSource = Math.max(0.2, c.sourceDuration - c.sourceStart);
          next.duration = Number(
            Math.max(0.25, remainingSource / patch.speed).toFixed(2),
          );
        }
        return next;
      }),
    );
  };

  const patchT1Clip = (id: string, patch: Partial<TextClip>, record = false) => {
    if (record) pushHistorySnapshot(currentSnapshot());
    patchPersisted({
      t1Clips: t1Clips.map((c) => (c.id === id ? { ...c, ...patch } : c)),
    });
  };

  const rulerStepSec = zoom >= 130 ? 0.5 : zoom >= 70 ? 1 : 2;
  const rulerTicks = useMemo(() => {
    const ticks: number[] = [];
    const maxSec = Math.ceil(totalDuration + 2);
    for (let t = 0; t <= maxSec; t += rulerStepSec) {
      ticks.push(Number(t.toFixed(2)));
    }
    return ticks;
  }, [totalDuration, rulerStepSec]);

  const audioBinAssets = useMemo(
    () => mediaBin.filter((a) => a.kind === 'audio'),
    [mediaBin],
  );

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
                  ? `Exporting ${progress}%`
                  : 'ffmpeg.wasm Standby'}
          </span>
        }
        actions={
          <>
            <button
              id="cut-undo-btn"
              type="button"
              className="btn btn-sm"
              title="Undo (Cmd/Ctrl+Z)"
              onClick={handleUndo}
              disabled={past.length === 0}
            >
              <Undo2 size={14} /> Undo
            </button>
            <button
              id="cut-redo-btn"
              type="button"
              className="btn btn-sm"
              title="Redo (Cmd/Ctrl+Shift+Z)"
              onClick={handleRedo}
              disabled={future.length === 0}
            >
              <Redo2 size={14} /> Redo
            </button>
          </>
        }
        exportId="cut-export-btn"
        exportLabel={isBusy ? 'Exporting…' : 'Export MP4'}
        onExport={() => void handleExport()}
        exportDisabled={v1Clips.length === 0 || isBusy}
      />

      <div className="cut-nle-root">
        {/* UPPER 3-PANEL WORKSPACE: Media Bin | Full-Bleed Preview | Contextual Inspector */}
        <div className="cut-upper-grid">
          {/* 1. LEFT PANEL: Media / Text / Audio Bin */}
          <aside className="cut-bin-panel" aria-label="Media, Text, and Audio Bin">
            <div className="cut-panel-tabs" role="tablist">
              <button
                id="cut-bin-tab-media"
                type="button"
                role="tab"
                aria-selected={binTab === 'media'}
                className={`cut-panel-tab ${binTab === 'media' ? 'active' : ''}`}
                onClick={() => setBinTab('media')}
              >
                <FolderOpen size={13} /> Media
              </button>
              <button
                id="cut-bin-tab-text"
                type="button"
                role="tab"
                aria-selected={binTab === 'text'}
                className={`cut-panel-tab ${binTab === 'text' ? 'active' : ''}`}
                onClick={() => setBinTab('text')}
              >
                <Type size={13} /> Text
              </button>
              <button
                id="cut-bin-tab-audio"
                type="button"
                role="tab"
                aria-selected={binTab === 'audio'}
                className={`cut-panel-tab ${binTab === 'audio' ? 'active' : ''}`}
                onClick={() => setBinTab('audio')}
              >
                <Music size={13} /> Audio
              </button>
            </div>

            <input
              ref={mediaInputRef}
              id="cut-file-input"
              type="file"
              accept="video/*,audio/*,image/*"
              multiple
              onChange={handleFileInput}
              style={{ display: 'none' }}
            />

            <div className="cut-bin-body">
              {binTab === 'media' && (
                <>
                  <div
                    className={`cut-dropzone ${dropZoneActive ? 'drag-over' : ''}`}
                    onDragOver={(e) => {
                      e.preventDefault();
                      setDropZoneActive(true);
                    }}
                    onDragLeave={() => setDropZoneActive(false)}
                    onDrop={handleDropZoneDrop}
                  >
                    <div style={{ fontSize: '0.76rem', fontWeight: 650, color: '#0f172a' }}>
                      Drop video, image, or audio
                    </div>
                    <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', justifyContent: 'center' }}>
                      <button
                        id="cut-import-btn"
                        type="button"
                        className="btn btn-sm btn-primary"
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
                        className="btn btn-sm"
                        onClick={() => void handleGenerateSampleVideo()}
                        disabled={generatingSample}
                      >
                        {generatingSample ? (
                          <Loader2 size={12} className="spin" />
                        ) : (
                          <Sparkles size={12} />
                        )}
                        Sample Video
                      </button>
                    </div>
                  </div>

                  {mediaBin.length === 0 ? (
                    <div
                      style={{
                        padding: '18px 8px',
                        textAlign: 'center',
                        fontSize: '0.76rem',
                        color: '#64748b',
                        lineHeight: 1.5,
                      }}
                    >
                      Your Media Bin is empty. Import files from disk or generate
                      a sample clip to start editing.
                    </div>
                  ) : (
                    <div className="cut-bin-grid">
                      {mediaBin.map((asset) => (
                        <div
                          key={asset.id}
                          className="cut-bin-card"
                          draggable
                          onDragStart={(e) => {
                            e.dataTransfer.setData(
                              'text/gleedwave-asset-id',
                              asset.id,
                            );
                          }}
                          title="Drag onto timeline or click + to add"
                        >
                          <div className="cut-bin-thumb">
                            {asset.kind === 'audio' ? (
                              <div
                                style={{
                                  width: '100%',
                                  height: '100%',
                                  padding: '10px 8px',
                                  background:
                                    'linear-gradient(135deg, #0f172a, #115e59)',
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: 1.5,
                                }}
                              >
                                {asset.waveform.slice(0, 28).map((pk, idx) => (
                                  <span
                                    key={idx}
                                    style={{
                                      flex: 1,
                                      height: `${Math.max(14, Math.round(pk * 100))}%`,
                                      background: '#5eead4',
                                      borderRadius: 2,
                                    }}
                                  />
                                ))}
                              </div>
                            ) : asset.thumbnails[0] ? (
                              <img src={asset.thumbnails[0]} alt={asset.name} />
                            ) : (
                              <Film size={20} color="#94a3b8" />
                            )}

                            <button
                              type="button"
                              className="cut-bin-add"
                              aria-label={`Add ${asset.name} to timeline`}
                              onClick={() => addAssetToTimeline(asset)}
                            >
                              <Plus size={13} />
                            </button>
                            <span className="cut-bin-dur">
                              {fmtTimecode(asset.duration)}
                            </span>
                          </div>
                          <div className="cut-bin-meta">
                            {asset.kind === 'video' ? (
                              <Film size={11} color="#2563eb" />
                            ) : asset.kind === 'image' ? (
                              <ImageIcon size={11} color="#0d9488" />
                            ) : (
                              <Music size={11} color="#0f766e" />
                            )}
                            <span className="cut-bin-name">{asset.name}</span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}

              {binTab === 'text' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  <div style={{ fontSize: '0.73rem', color: '#64748b' }}>
                    Click any preset to insert a T1 overlay at the playhead (
                    <span className="mono">{fmtTimecode(playhead)}</span>).
                  </div>
                  {TEXT_PRESETS.map((preset) => (
                    <button
                      key={preset.label}
                      id={`cut-text-preset-${preset.label.toLowerCase().replace(/\s+/g, '-')}`}
                      type="button"
                      className="cut-text-preset"
                      onClick={() => handleAddTextPreset(preset.template)}
                    >
                      <div>
                        <div style={{ fontSize: '0.8rem', fontWeight: 650 }}>
                          {preset.label}
                        </div>
                        <div style={{ fontSize: '0.7rem', color: '#64748b' }}>
                          {preset.desc}
                        </div>
                      </div>
                      <Plus size={14} color="#2563eb" />
                    </button>
                  ))}
                </div>
              )}

              {binTab === 'audio' && (
                <>
                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      type="button"
                      className="btn btn-sm btn-primary"
                      style={{ flex: 1 }}
                      onClick={() => mediaInputRef.current?.click()}
                    >
                      <Upload size={12} /> Import Audio
                    </button>
                    <button
                      id="cut-sample-audio-btn"
                      type="button"
                      className="btn btn-sm"
                      style={{ flex: 1 }}
                      onClick={() => void handleGenerateSampleAudio()}
                      disabled={generatingSample}
                    >
                      <Sparkles size={12} /> Synth Bed
                    </button>
                  </div>

                  {audioBinAssets.length === 0 ? (
                    <div
                      style={{
                        padding: '16px 6px',
                        textAlign: 'center',
                        fontSize: '0.75rem',
                        color: '#64748b',
                      }}
                    >
                      Import MP3/WAV audio or click <strong>Synth Bed</strong> to
                      add a waveform clip to A1.
                    </div>
                  ) : (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                      {audioBinAssets.map((asset) => (
                        <div
                          key={asset.id}
                          className="cut-text-preset"
                          draggable
                          onDragStart={(e) => {
                            e.dataTransfer.setData(
                              'text/gleedwave-asset-id',
                              asset.id,
                            );
                          }}
                          onClick={() => addAssetToTimeline(asset)}
                        >
                          <div style={{ minWidth: 0, flex: 1 }}>
                            <div
                              style={{
                                fontSize: '0.76rem',
                                fontWeight: 650,
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                whiteSpace: 'nowrap',
                              }}
                            >
                              {asset.name}
                            </div>
                            <div
                              style={{
                                height: 18,
                                marginTop: 4,
                                display: 'flex',
                                alignItems: 'center',
                                gap: 1.5,
                              }}
                            >
                              {asset.waveform.slice(0, 36).map((pk, idx) => (
                                <span
                                  key={idx}
                                  style={{
                                    flex: 1,
                                    height: `${Math.max(18, Math.round(pk * 100))}%`,
                                    background: '#0d9488',
                                    borderRadius: 2,
                                  }}
                                />
                              ))}
                            </div>
                          </div>
                          <span className="mono" style={{ fontSize: '0.68rem', color: '#64748b' }}>
                            {fmtTimecode(asset.duration)}
                          </span>
                          <Plus size={14} color="#0d9488" />
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          </aside>

          {/* 2. CENTER PANEL: Full-Bleed Large 16:9 Preview Canvas */}
          <section className="cut-center-stage" aria-label="16:9 video preview stage">
            <audio ref={audioRef} style={{ display: 'none' }} />

            <div className="cut-stage-canvas-area">
              <div className="cut-preview-frame">
                <div className="cut-preview-box-16x9">
                  {activeV1Clip && activeV1Asset ? (
                    activeV1Clip.kind === 'image' ? (
                      <img
                        src={activeV1Asset.url}
                        alt={activeV1Clip.name}
                        className="cut-preview-image"
                        style={activeV1VisualStyle}
                      />
                    ) : (
                      <video
                        ref={videoRef}
                        className="cut-preview-video"
                        playsInline
                        muted={v1Muted}
                        style={activeV1VisualStyle}
                      />
                    )
                  ) : (
                    <>
                      <video
                        ref={videoRef}
                        style={{ display: 'none' }}
                        playsInline
                        muted={v1Muted}
                      />
                      <div
                        style={{
                          padding: 20,
                          textAlign: 'center',
                          color: '#94a3b8',
                          display: 'flex',
                          flexDirection: 'column',
                          alignItems: 'center',
                          gap: 8,
                        }}
                      >
                        <Film size={28} color="#3b82f6" />
                        <div style={{ fontSize: '0.9rem', fontWeight: 650, color: '#f8fafc' }}>
                          {v1Clips.length === 0
                            ? 'Add media from the Bin to begin editing'
                            : 'Playhead is over an empty gap'}
                        </div>
                        <div style={{ fontSize: '0.75rem', maxWidth: 340 }}>
                          Import videos, images, or audio on the left, or click
                          Sample Video to test filmstrips, trims, grading, and MP4 export.
                        </div>
                      </div>
                    </>
                  )}

                  {/* Live T1 Text Overlay Composition */}
                  {activeT1Clips.length > 0 && (
                    <div
                      className="cut-preview-overlay-layer"
                      aria-label="Live T1 text overlays"
                    >
                      {(['top', 'center', 'bottom'] as OverlayPosition[]).map((slot) => {
                        const slotClips = activeT1Clips.filter(
                          (c) => c.position === slot,
                        );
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
                            {slotClips.map((tClip) => {
                              const localT = Math.max(0, playhead - tClip.start);
                              const fade = computeFadeMultiplier(
                                localT,
                                tClip.duration,
                                tClip.fadeIn,
                                tClip.fadeOut,
                              );
                              return (
                                <div
                                  key={tClip.id}
                                  className="cut-overlay-pill"
                                  style={{
                                    color: tClip.color,
                                    background: tClip.bgColor,
                                    fontSize: `${tClip.fontSize}px`,
                                    opacity: Math.max(0, Math.min(1, tClip.opacity * fade)),
                                  }}
                                >
                                  {tClip.text}
                                </div>
                              );
                            })}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Compact Dark Transport Bar */}
            <div className="cut-stage-transport">
              <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                <button
                  id="cut-jump-start-btn"
                  type="button"
                  className="cut-dark-btn"
                  title="Jump to start"
                  onClick={() => {
                    setIsPlaying(false);
                    setPlayhead(0);
                  }}
                >
                  <SkipBack size={13} />
                </button>
                <button
                  id="cut-play-btn"
                  type="button"
                  className="cut-dark-btn primary"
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
                <button
                  type="button"
                  className="cut-dark-btn"
                  title="Jump to end"
                  onClick={() => {
                    setIsPlaying(false);
                    setPlayhead(totalDuration);
                  }}
                >
                  <SkipForward size={13} />
                </button>
              </div>

              <div className="mono" style={{ fontSize: '0.78rem', fontWeight: 600 }}>
                {fmtTimecode(playhead)}{' '}
                <span style={{ opacity: 0.5 }}>/ {fmtTimecode(totalDuration)}</span>
              </div>

              <div
                className="mono"
                style={{ fontSize: '0.7rem', color: '#94a3b8' }}
              >
                16:9 · 1280×720
              </div>
            </div>
          </section>

          {/* 3. RIGHT PANEL: Contextual Clip & Export Inspector */}
          <aside className="cut-inspector-panel" aria-label="Clip and export inspector">
            <div
              className="cut-panel-tabs"
              style={{ gridTemplateColumns: 'repeat(2, 1fr)' }}
              role="tablist"
            >
              <button
                id="cut-inspector-tab-clip"
                type="button"
                role="tab"
                aria-selected={inspectorTab === 'clip'}
                className={`cut-panel-tab ${inspectorTab === 'clip' ? 'active' : ''}`}
                onClick={() => setInspectorTab('clip')}
              >
                <SlidersHorizontal size={13} /> Clip
              </button>
              <button
                id="cut-inspector-tab-export"
                type="button"
                role="tab"
                aria-selected={inspectorTab === 'export'}
                className={`cut-panel-tab ${inspectorTab === 'export' ? 'active' : ''}`}
                onClick={() => setInspectorTab('export')}
              >
                <Download size={13} /> Export
              </button>
            </div>

            <div className="cut-inspector-body">
              {inspectorTab === 'clip' ? (
                <>
                  {selectedKeys.length > 1 ? (
                    <section className="inspector-section">
                      <h2 className="inspector-title">
                        Multi-Selection ({selectedKeys.length} clips)
                      </h2>
                      <div style={{ fontSize: '0.78rem', color: '#475569' }}>
                        Bulk actions apply to all selected clips across tracks.
                      </div>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ flex: 1 }}
                          onClick={handleSplitAtPlayhead}
                        >
                          <Scissors size={13} /> Split All (S)
                        </button>
                        <button
                          type="button"
                          className="btn btn-sm"
                          style={{ flex: 1 }}
                          onClick={handleDeleteSelected}
                        >
                          <Trash2 size={13} /> Delete All
                        </button>
                      </div>
                    </section>
                  ) : selectedV1 ? (
                    <>
                      <section className="inspector-section">
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 6,
                          }}
                        >
                          <h2 className="inspector-title">V1 · {selectedV1.name}</h2>
                          <button
                            type="button"
                            className="btn btn-icon btn-sm"
                            title="Reset clip adjustments"
                            onClick={() =>
                              patchV1Clip(
                                selectedV1.id,
                                {
                                  speed: 1,
                                  volume: 1,
                                  opacity: 1,
                                  fadeIn: 0,
                                  fadeOut: 0,
                                  brightness: 100,
                                  contrast: 100,
                                  saturate: 100,
                                },
                                true,
                              )
                            }
                          >
                            <RotateCcw size={12} />
                          </button>
                        </div>

                        {selectedV1.kind === 'video' && (
                          <label className="control-row">
                            <span className="control-label-row">
                              <span>Speed</span>
                              <span className="mono">{selectedV1.speed.toFixed(2)}x</span>
                            </span>
                            <input
                              id="cut-clip-speed"
                              type="range"
                              min={0.5}
                              max={2}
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
                        )}

                        {selectedV1.kind === 'video' && (
                          <label className="control-row">
                            <span className="control-label-row">
                              <span>Volume</span>
                              <span className="mono">
                                {Math.round(selectedV1.volume * 100)}%
                              </span>
                            </span>
                            <input
                              id="cut-clip-volume"
                              type="range"
                              min={0}
                              max={2}
                              step={0.05}
                              value={selectedV1.volume}
                              onChange={(e) =>
                                patchV1Clip(selectedV1.id, {
                                  volume: Number(e.target.value),
                                })
                              }
                              className="range-input"
                            />
                          </label>
                        )}

                        <label className="control-row">
                          <span className="control-label-row">
                            <span>Opacity</span>
                            <span className="mono">
                              {Math.round(selectedV1.opacity * 100)}%
                            </span>
                          </span>
                          <input
                            id="cut-clip-opacity"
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

                      <section className="inspector-section">
                        <h2 className="inspector-title">Color Adjustments</h2>
                        <label className="control-row">
                          <span className="control-label-row">
                            <span>Brightness</span>
                            <span className="mono">{selectedV1.brightness}%</span>
                          </span>
                          <input
                            id="cut-clip-brightness"
                            type="range"
                            min={50}
                            max={150}
                            value={selectedV1.brightness}
                            onChange={(e) =>
                              patchV1Clip(selectedV1.id, {
                                brightness: Number(e.target.value),
                              })
                            }
                            className="range-input"
                          />
                        </label>

                        <label className="control-row">
                          <span className="control-label-row">
                            <span>Contrast</span>
                            <span className="mono">{selectedV1.contrast}%</span>
                          </span>
                          <input
                            id="cut-clip-contrast"
                            type="range"
                            min={50}
                            max={150}
                            value={selectedV1.contrast}
                            onChange={(e) =>
                              patchV1Clip(selectedV1.id, {
                                contrast: Number(e.target.value),
                              })
                            }
                            className="range-input"
                          />
                        </label>

                        <label className="control-row">
                          <span className="control-label-row">
                            <span>Saturation</span>
                            <span className="mono">{selectedV1.saturate}%</span>
                          </span>
                          <input
                            id="cut-clip-saturation"
                            type="range"
                            min={0}
                            max={200}
                            value={selectedV1.saturate}
                            onChange={(e) =>
                              patchV1Clip(selectedV1.id, {
                                saturate: Number(e.target.value),
                              })
                            }
                            className="range-input"
                          />
                        </label>
                      </section>
                    </>
                  ) : selectedA1 ? (
                    <section className="inspector-section">
                      <h2 className="inspector-title">A1 · {selectedA1.name}</h2>

                      <label className="control-row">
                        <span className="control-label-row">
                          <span>Speed</span>
                          <span className="mono">{selectedA1.speed.toFixed(2)}x</span>
                        </span>
                        <input
                          type="range"
                          min={0.5}
                          max={2}
                          step={0.05}
                          value={selectedA1.speed}
                          onChange={(e) =>
                            patchA1Clip(selectedA1.id, {
                              speed: Number(e.target.value),
                            })
                          }
                          className="range-input"
                        />
                      </label>

                      <label className="control-row">
                        <span className="control-label-row">
                          <span>Volume</span>
                          <span className="mono">
                            {Math.round(selectedA1.volume * 100)}%
                          </span>
                        </span>
                        <input
                          type="range"
                          min={0}
                          max={2}
                          step={0.05}
                          value={selectedA1.volume}
                          onChange={(e) =>
                            patchA1Clip(selectedA1.id, {
                              volume: Number(e.target.value),
                            })
                          }
                          className="range-input"
                        />
                      </label>

                      <div className="segmented-grid">
                        <label className="control-row">
                          <span className="control-label-row">
                            <span>Fade In</span>
                            <span className="mono">{selectedA1.fadeIn.toFixed(1)}s</span>
                          </span>
                          <input
                            type="range"
                            min={0}
                            max={Math.min(3, selectedA1.duration / 2)}
                            step={0.1}
                            value={selectedA1.fadeIn}
                            onChange={(e) =>
                              patchA1Clip(selectedA1.id, {
                                fadeIn: Number(e.target.value),
                              })
                            }
                            className="range-input"
                          />
                        </label>
                        <label className="control-row">
                          <span className="control-label-row">
                            <span>Fade Out</span>
                            <span className="mono">{selectedA1.fadeOut.toFixed(1)}s</span>
                          </span>
                          <input
                            type="range"
                            min={0}
                            max={Math.min(3, selectedA1.duration / 2)}
                            step={0.1}
                            value={selectedA1.fadeOut}
                            onChange={(e) =>
                              patchA1Clip(selectedA1.id, {
                                fadeOut: Number(e.target.value),
                              })
                            }
                            className="range-input"
                          />
                        </label>
                      </div>
                    </section>
                  ) : selectedT1 ? (
                    <section className="inspector-section">
                      <h2 className="inspector-title">T1 Text Overlay</h2>
                      <label className="control-row">
                        <span className="control-label-row">Caption Text</span>
                        <input
                          id="cut-t1-text-input"
                          type="text"
                          className="text-input"
                          value={selectedT1.text}
                          onChange={(e) =>
                            patchT1Clip(selectedT1.id, { text: e.target.value })
                          }
                        />
                      </label>

                      <div
                        className="segmented-grid"
                        style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}
                      >
                        {(['top', 'center', 'bottom'] as OverlayPosition[]).map((pos) => (
                          <button
                            key={pos}
                            type="button"
                            className={`btn btn-sm ${selectedT1.position === pos ? 'btn-active' : ''}`}
                            onClick={() =>
                              patchT1Clip(selectedT1.id, { position: pos }, true)
                            }
                          >
                            {pos[0].toUpperCase() + pos.slice(1)}
                          </button>
                        ))}
                      </div>

                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 5, fontSize: '0.75rem' }}>
                          <span>Text</span>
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
                            max={52}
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

                      <label className="control-row">
                        <span className="control-label-row">
                          <span>Opacity</span>
                          <span className="mono">
                            {Math.round(selectedT1.opacity * 100)}%
                          </span>
                        </span>
                        <input
                          type="range"
                          min={0.1}
                          max={1}
                          step={0.05}
                          value={selectedT1.opacity}
                          onChange={(e) =>
                            patchT1Clip(selectedT1.id, {
                              opacity: Number(e.target.value),
                            })
                          }
                          className="range-input"
                        />
                      </label>

                      <div className="segmented-grid">
                        <label className="control-row">
                          <span className="control-label-row">
                            <span>Fade In</span>
                            <span className="mono">{selectedT1.fadeIn.toFixed(1)}s</span>
                          </span>
                          <input
                            type="range"
                            min={0}
                            max={2}
                            step={0.1}
                            value={selectedT1.fadeIn}
                            onChange={(e) =>
                              patchT1Clip(selectedT1.id, {
                                fadeIn: Number(e.target.value),
                              })
                            }
                            className="range-input"
                          />
                        </label>
                        <label className="control-row">
                          <span className="control-label-row">
                            <span>Fade Out</span>
                            <span className="mono">{selectedT1.fadeOut.toFixed(1)}s</span>
                          </span>
                          <input
                            type="range"
                            min={0}
                            max={2}
                            step={0.1}
                            value={selectedT1.fadeOut}
                            onChange={(e) =>
                              patchT1Clip(selectedT1.id, {
                                fadeOut: Number(e.target.value),
                              })
                            }
                            className="range-input"
                          />
                        </label>
                      </div>
                    </section>
                  ) : (
                    <div
                      style={{
                        padding: '18px 4px',
                        fontSize: '0.78rem',
                        color: '#64748b',
                        lineHeight: 1.55,
                      }}
                    >
                      Select any clip on <strong>V1</strong>, <strong>A1</strong>,
                      or <strong>T1</strong> to adjust speed, volume, opacity,
                      fades, color grading, or overlay text.
                    </div>
                  )}
                </>
              ) : (
                <section className="inspector-section">
                  <h2 className="inspector-title">Multi-Clip MP4 Export</h2>

                  <div style={{ fontSize: '0.75rem', color: '#475569' }}>
                    Sequence: <strong>{v1Clips.length} V1</strong> ·{' '}
                    <strong>{a1Clips.length} A1</strong> ·{' '}
                    <strong>{t1Clips.length} T1</strong> (
                    <span className="mono">{fmtTimecode(totalDuration)}</span>)
                  </div>

                  <select
                    id="cut-export-mode"
                    className="select-input"
                    value={exportMode}
                    onChange={(e) =>
                      patchPersisted({ exportMode: e.target.value as ExportMode })
                    }
                  >
                    <option value="sequence-mp4">
                      Multi-Clip Sequence MP4 (H.264 + FX)
                    </option>
                    <option value="single-copy">
                      Fast Single-Clip Stream Copy
                    </option>
                  </select>

                  {exportMode === 'sequence-mp4' && (
                    <label
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: 8,
                        fontSize: '0.78rem',
                        color: '#334155',
                        cursor: 'pointer',
                      }}
                    >
                      <input
                        id="cut-burn-text-checkbox"
                        type="checkbox"
                        checked={burnTextOverlays}
                        onChange={(e) =>
                          patchPersisted({ burnTextOverlays: e.target.checked })
                        }
                      />
                      <span>Burn in T1 text overlays</span>
                    </label>
                  )}

                  <div style={{ display: 'flex', gap: 6 }}>
                    <button
                      id="cut-preload-ffmpeg-btn"
                      type="button"
                      className="btn btn-sm"
                      style={{ flex: 1 }}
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
                      {ffmpegStatus === 'ready' ? 'Core Ready' : 'Preload Core'}
                    </button>

                    <button
                      type="button"
                      className="btn btn-sm btn-accent"
                      style={{ flex: 1 }}
                      onClick={() => void handleExport()}
                      disabled={v1Clips.length === 0 || isBusy}
                    >
                      <Download size={13} /> Export MP4
                    </button>
                  </div>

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
                        size={15}
                        color="#059669"
                        style={{ flexShrink: 0, marginTop: 2 }}
                      />
                    ) : (
                      <ShieldAlert
                        size={15}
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
                        fontSize: '0.66rem',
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
                        <CheckCircle2 size={14} /> Export ready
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
              )}
            </div>
          </aside>
        </div>

        {/* 4. BOTTOM FULL-WIDTH RICH MULTI-TRACK TIMELINE */}
        <div className="cut-timeline-dock">
          <div className="cut-timeline-toolbar">
            <div className="cut-timeline-group">
              <button
                id="cut-split-btn"
                type="button"
                className="btn btn-sm"
                title="Split clip(s) at playhead (S)"
                onClick={handleSplitAtPlayhead}
                disabled={v1Clips.length === 0 && a1Clips.length === 0 && t1Clips.length === 0}
              >
                <Scissors size={13} /> Split (S)
              </button>
              <button
                id="cut-duplicate-btn"
                type="button"
                className="btn btn-sm"
                title="Duplicate selected clip"
                onClick={handleDuplicateSelected}
                disabled={selectedKeys.length !== 1}
              >
                <Copy size={13} /> Duplicate
              </button>
              <button
                id="cut-delete-btn"
                type="button"
                className="btn btn-sm"
                title="Delete selected clip(s) (Del)"
                onClick={handleDeleteSelected}
                disabled={selectedKeys.length === 0}
              >
                <Trash2 size={13} /> Delete
                {selectedKeys.length > 1 ? ` (${selectedKeys.length})` : ''}
              </button>
              <button
                id="cut-snap-btn"
                type="button"
                className={`btn btn-sm ${snapEnabled ? 'btn-active' : ''}`}
                title="Toggle magnetic edge snapping"
                onClick={() => patchPersisted({ snapEnabled: !snapEnabled })}
              >
                <Magnet size={13} /> Snap
              </button>
              <button
                id="cut-add-text-btn"
                type="button"
                className="btn btn-sm"
                onClick={() => handleAddTextPreset(TEXT_PRESETS[0].template)}
              >
                <Type size={13} /> + Text
              </button>
            </div>

            <div className="cut-timeline-group">
              <span style={{ fontSize: '0.7rem', color: '#64748b' }}>
                Shift+Click multi-select · Drag edges to trim
              </span>
              <button
                id="cut-zoom-out-btn"
                type="button"
                className="btn btn-icon btn-sm"
                title="Zoom out"
                onClick={() =>
                  patchPersisted({ zoom: Math.max(40, zoom - 20) })
                }
              >
                <ZoomOut size={13} />
              </button>
              <input
                id="cut-zoom-slider"
                type="range"
                min={40}
                max={200}
                step={5}
                value={zoom}
                onChange={(e) =>
                  patchPersisted({ zoom: Number(e.target.value) })
                }
                className="range-input"
                style={{ width: 88 }}
                aria-label="Timeline zoom"
              />
              <button
                id="cut-zoom-in-btn"
                type="button"
                className="btn btn-icon btn-sm"
                title="Zoom in"
                onClick={() =>
                  patchPersisted({ zoom: Math.min(200, zoom + 20) })
                }
              >
                <ZoomIn size={13} />
              </button>
              <span className="mono" style={{ fontSize: '0.68rem', color: '#64748b' }}>
                {Math.round((zoom / 95) * 100)}%
              </span>
            </div>
          </div>

          <div className="cut-timeline-viewport">
            <div className="cut-track-headers">
              <div className="cut-ruler-corner">
                <span>Timeline</span>
                <span className="mono">3</span>
              </div>

              <div className="cut-track-header v1">
                <div className="cut-track-name">
                  <span className="cut-track-code">V1 · Video</span>
                  <span className="cut-track-sub">{v1Clips.length} clips</span>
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

              <div className="cut-track-header a1">
                <div className="cut-track-name">
                  <span className="cut-track-code">A1 · Audio</span>
                  <span className="cut-track-sub">{a1Clips.length} clips</span>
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

              <div className="cut-track-header t1">
                <div className="cut-track-name">
                  <span className="cut-track-code">T1 · Text</span>
                  <span className="cut-track-sub">{t1Clips.length} overlays</span>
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

            <div className="cut-tracks-scroll">
              <div
                ref={tracksCanvasRef}
                className="cut-tracks-canvas"
                style={{ width: `${timelineWidthPx}px` }}
                onPointerMove={handleClipPointerMove}
                onPointerUp={handleClipPointerUp}
              >
                {/* Scrubbable Time Ruler */}
                <div
                  id="cut-time-ruler"
                  className="cut-ruler"
                  onPointerDown={(e) => {
                    scrubbingRef.current = true;
                    setIsPlaying(false);
                    e.currentTarget.setPointerCapture(e.pointerId);
                    scrubToClientX(e.clientX);
                  }}
                  onPointerMove={(e) => {
                    if (scrubbingRef.current) scrubToClientX(e.clientX);
                  }}
                  onPointerUp={() => {
                    scrubbingRef.current = false;
                  }}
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

                {/* V1 Video / Image Lane with Real Filmstrip Thumbnails */}
                <div
                  className={`cut-lane v1 ${v1Muted ? 'muted-lane' : ''}`}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => handleLaneDrop(e, 'V1')}
                  onPointerDown={(e) => {
                    if (e.target === e.currentTarget) {
                      setIsPlaying(false);
                      setSelectedKeys([]);
                      scrubToClientX(e.clientX);
                    }
                  }}
                >
                  {v1Clips.map((clip) => {
                    const key = clipKey('V1', clip.id);
                    const isSel = selectedKeys.includes(key);
                    const asset = mediaBinById.get(clip.mediaId);
                    const thumbs = asset?.thumbnails ?? [];
                    const clipWidth = Math.max(40, clip.duration * zoom - 2);
                    const tileCount = Math.max(1, Math.min(12, Math.ceil(clipWidth / 68)));

                    return (
                      <div
                        key={clip.id}
                        className={`cut-clip cut-clip-video ${isSel ? 'selected' : ''}`}
                        style={{
                          left: `${clip.start * zoom}px`,
                          width: `${clipWidth}px`,
                        }}
                        onPointerDown={(e) =>
                          handleClipPointerDown(e, 'V1', clip.id, 'move')
                        }
                      >
                        {thumbs.length > 0 && (
                          <div className="cut-clip-filmstrip">
                            {Array.from({ length: tileCount }, (_, idx) => {
                              const thumbIdx = Math.min(
                                thumbs.length - 1,
                                Math.floor((idx / tileCount) * thumbs.length),
                              );
                              return (
                                <img
                                  key={idx}
                                  src={thumbs[thumbIdx]}
                                  alt=""
                                  draggable={false}
                                />
                              );
                            })}
                          </div>
                        )}

                        <div className="cut-clip-badge-bar">
                          <span className="cut-clip-label">{clip.name}</span>
                          <span className="cut-clip-dur">
                            {clip.speed !== 1 ? `${clip.speed}x · ` : ''}
                            {clip.duration.toFixed(1)}s
                          </span>
                        </div>

                        <span
                          className="cut-trim-handle left"
                          title="Drag to trim start"
                          onPointerDown={(e) =>
                            handleClipPointerDown(e, 'V1', clip.id, 'trim-left')
                          }
                        />
                        <span
                          className="cut-trim-handle right"
                          title="Drag to trim end"
                          onPointerDown={(e) =>
                            handleClipPointerDown(e, 'V1', clip.id, 'trim-right')
                          }
                        />
                      </div>
                    );
                  })}
                </div>

                {/* A1 Audio Lane with Real Web Audio Waveforms */}
                <div
                  className={`cut-lane a1 ${a1Muted ? 'muted-lane' : ''}`}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => handleLaneDrop(e, 'A1')}
                  onPointerDown={(e) => {
                    if (e.target === e.currentTarget) {
                      setIsPlaying(false);
                      setSelectedKeys([]);
                      scrubToClientX(e.clientX);
                    }
                  }}
                >
                  {a1Clips.map((clip) => {
                    const key = clipKey('A1', clip.id);
                    const isSel = selectedKeys.includes(key);
                    const asset = mediaBinById.get(clip.mediaId);
                    const peaks = asset?.waveform ?? [];
                    const clipWidth = Math.max(40, clip.duration * zoom - 2);

                    return (
                      <div
                        key={clip.id}
                        className={`cut-clip cut-clip-audio ${isSel ? 'selected' : ''}`}
                        style={{
                          left: `${clip.start * zoom}px`,
                          width: `${clipWidth}px`,
                        }}
                        onPointerDown={(e) =>
                          handleClipPointerDown(e, 'A1', clip.id, 'move')
                        }
                      >
                        {peaks.length > 0 && (
                          <div className="cut-clip-waveform">
                            {peaks.slice(0, Math.min(peaks.length, Math.max(16, Math.floor(clipWidth / 4)))).map((pk, idx) => (
                              <span
                                key={idx}
                                className="cut-wave-bar"
                                style={{
                                  height: `${Math.max(14, Math.round(pk * 100))}%`,
                                }}
                              />
                            ))}
                          </div>
                        )}

                        <div className="cut-clip-badge-bar">
                          <span className="cut-clip-label">{clip.name}</span>
                          <span className="cut-clip-dur">
                            {clip.duration.toFixed(1)}s
                          </span>
                        </div>

                        <span
                          className="cut-trim-handle left"
                          title="Drag to trim start"
                          onPointerDown={(e) =>
                            handleClipPointerDown(e, 'A1', clip.id, 'trim-left')
                          }
                        />
                        <span
                          className="cut-trim-handle right"
                          title="Drag to trim end"
                          onPointerDown={(e) =>
                            handleClipPointerDown(e, 'A1', clip.id, 'trim-right')
                          }
                        />
                      </div>
                    );
                  })}
                </div>

                {/* T1 Text Overlay Lane */}
                <div
                  className={`cut-lane t1 ${!t1Visible ? 'muted-lane' : ''}`}
                  onPointerDown={(e) => {
                    if (e.target === e.currentTarget) {
                      setIsPlaying(false);
                      setSelectedKeys([]);
                      scrubToClientX(e.clientX);
                    }
                  }}
                >
                  {t1Clips.map((tClip) => {
                    const key = clipKey('T1', tClip.id);
                    const isSel = selectedKeys.includes(key);
                    return (
                      <div
                        key={tClip.id}
                        className={`cut-clip cut-clip-text ${isSel ? 'selected' : ''}`}
                        style={{
                          left: `${tClip.start * zoom}px`,
                          width: `${Math.max(44, tClip.duration * zoom - 2)}px`,
                        }}
                        onPointerDown={(e) =>
                          handleClipPointerDown(e, 'T1', tClip.id, 'move')
                        }
                      >
                        <div className="cut-clip-badge-bar">
                          <span className="cut-clip-label">
                            {tClip.text || 'Text'}
                          </span>
                          <span className="cut-clip-dur">
                            {tClip.duration.toFixed(1)}s
                          </span>
                        </div>

                        <span
                          className="cut-trim-handle left"
                          title="Drag to trim start"
                          onPointerDown={(e) =>
                            handleClipPointerDown(e, 'T1', tClip.id, 'trim-left')
                          }
                        />
                        <span
                          className="cut-trim-handle right"
                          title="Drag to trim end"
                          onPointerDown={(e) =>
                            handleClipPointerDown(e, 'T1', tClip.id, 'trim-right')
                          }
                        />
                      </div>
                    );
                  })}
                </div>

                {/* Magnetic Snap Guide */}
                {snapGuideTime !== null && (
                  <div
                    className="cut-snap-guide"
                    style={{ left: `${snapGuideTime * zoom}px` }}
                  />
                )}

                {/* Vertical Playhead Needle */}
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
    </div>
  );
}
