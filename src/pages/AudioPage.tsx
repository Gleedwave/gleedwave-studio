import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { consumeStudioHandoff, handoffPayloadToFile } from '../lib/studioHandoff';
import { useStudioProject } from '../utils/projectStore';
import {
  decodeBlobToAudioBuffer,
  extractWaveformPeaks,
  saveAudioAsset,
} from '../audio/audioAssetStore';
import {
  ensureProceduralSoundAsset,
  type ProceduralSoundMeta,
} from '../audio/synthAndSounds';
import {
  TRACK_KIND_META,
  createDefaultAudioProjectState,
  createDefaultFx,
  createDefaultProEq,
  createId,
  normalizeAudioProjectState,
  type AudioClip,
  type AudioRailTab,
  type AudioStudioProjectState,
  type DawTrack,
  type LibraryAssetItem,
  type MusicalKey,
  type ProEqConfig,
  type TrackKind,
} from '../audio/types';
import { AudioDawEngine, getProjectEndSeconds } from '../audio/webAudioEngine';
import { AudioIconRail } from '../audio/components/AudioIconRail';
import {
  EffectsDrawer,
  LibraryDrawer,
  MixerView,
  RecordDrawer,
} from '../audio/components/AudioSideDrawers';
import { AudioTopBar } from '../audio/components/AudioTopBar';
import { ProEqEditor } from '../audio/components/ProEqEditor';
import { TimelineWorkspace } from '../audio/components/TimelineWorkspace';
import { TrackDetailsPanel } from '../audio/components/TrackDetailsPanel';
import { TransportBar } from '../audio/components/TransportBar';
import '../audio/audioStudio.css';

const AudioExportModal = lazy(() =>
  import('../audio/components/AudioExportModal').then((m) => ({
    default: m.AudioExportModal,
  })),
);

const AUDIO_THEME_KEY = 'gleedwave.audio.theme.v1';
const MAX_HISTORY = 35;

export default function AudioPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const consumedHandoffIdRef = useRef<string | null>(null);

  const {
    projectName,
    setProjectName,
    data: rawState,
    setData: setProjectData,
    saveStatus,
  } = useStudioProject<AudioStudioProjectState>({
    toolId: 'audio',
    defaultName: 'Midnight Session',
    initialData: createDefaultAudioProjectState(),
    schemaVersion: 3,
    normalize: normalizeAudioProjectState,
    getSummary: (raw) => {
      const s = normalizeAudioProjectState(raw);
      return `${s.bpm} BPM · ${s.musicalKey} · ${s.tracks.length} tracks`;
    },
  });

  const state = useMemo(() => normalizeAudioProjectState(rawState), [rawState]);
  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  // Default to Dark Obsidian (#0D0F14) with a clean Light mode toggle
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    if (typeof window === 'undefined') return 'dark';
    try {
      const saved = window.localStorage.getItem(AUDIO_THEME_KEY);
      if (saved === 'light' || saved === 'dark') return saved;
    } catch {
      // ignore
    }
    return 'dark';
  });

  useEffect(() => {
    document.title = 'Audio — Gleedwave Studio';
    try {
      window.localStorage.setItem(AUDIO_THEME_KEY, theme);
    } catch {
      // ignore
    }
  }, [theme]);

  // History Stacks
  const [undoStack, setUndoStack] = useState<AudioStudioProjectState[]>([]);
  const [redoStack, setRedoStack] = useState<AudioStudioProjectState[]>([]);

  const commitState = useCallback(
    (
      updater: (prev: AudioStudioProjectState) => AudioStudioProjectState,
      recordUndo = true,
    ) => {
      setProjectData((prevRaw) => {
        const prev = normalizeAudioProjectState(prevRaw);
        const next = updater(prev);
        if (recordUndo) {
          setUndoStack((hist) => [...hist.slice(-(MAX_HISTORY - 1)), prev]);
          setRedoStack([]);
        }
        return next;
      });
    },
    [setProjectData],
  );

  const handleUndo = useCallback(() => {
    setUndoStack((hist) => {
      if (hist.length === 0) return hist;
      const previous = hist[hist.length - 1];
      setRedoStack((r) => [...r, stateRef.current]);
      setProjectData(previous);
      return hist.slice(0, -1);
    });
  }, [setProjectData]);

  const handleRedo = useCallback(() => {
    setRedoStack((hist) => {
      if (hist.length === 0) return hist;
      const next = hist[hist.length - 1];
      setUndoStack((u) => [...u, stateRef.current]);
      setProjectData(next);
      return hist.slice(0, -1);
    });
  }, [setProjectData]);

  // Active Navigation & Selection
  const [activeTab, setActiveTab] = useState<AudioRailTab>('tracks');
  const [selectedTrackId, setSelectedTrackId] = useState<string | null>(
    () => state.tracks[0]?.id ?? null,
  );
  const [selectedClipId, setSelectedClipId] = useState<string | null>(
    () => state.clips[0]?.id ?? null,
  );
  const [detailsOpen, setDetailsOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : true,
  );
  const [eqTargetMode, setEqTargetMode] = useState<'track' | 'master'>('track');
  const [exportOpen, setExportOpen] = useState(false);
  const [saveToast, setSaveToast] = useState<string | null>(null);

  // Playback State
  const engineRef = useRef<AudioDawEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new AudioDawEngine();
  }
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [masterLevel, setMasterLevel] = useState(0);
  const [trackLevels, setTrackLevels] = useState<Record<string, number>>({});

  // Recording State
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [micLevel, setMicLevel] = useState(0);
  const [recordError, setRecordError] = useState<string | null>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const recordChunksRef = useRef<Blob[]>([]);
  const recordStartRef = useRef<number>(0);
  const recordTimerRef = useRef<number | null>(null);
  const micAnalyserRef = useRef<AnalyserNode | null>(null);
  const micCtxRef = useRef<AudioContext | null>(null);

  // Keep selected track valid
  const selectedTrack = useMemo(
    () => state.tracks.find((t) => t.id === selectedTrackId) ?? state.tracks[0] ?? null,
    [state.tracks, selectedTrackId],
  );

  const selectedTrackClips = useMemo(
    () =>
      selectedTrack ? state.clips.filter((c) => c.trackId === selectedTrack.id) : [],
    [state.clips, selectedTrack],
  );

  const totalDurationSec = useMemo(() => getProjectEndSeconds(state), [state]);

  // Live sync Web Audio DSP parameters while playing
  useEffect(() => {
    engineRef.current?.syncLiveState(state);
  }, [state]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      engineRef.current?.dispose();
      if (recordTimerRef.current !== null) window.clearInterval(recordTimerRef.current);
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
      if (micCtxRef.current) {
        void micCtxRef.current.close().catch(() => {});
      }
    };
  }, []);

  // Playback RAF Loop
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;

    const tick = () => {
      const engine = engineRef.current;
      if (!engine || !engine.isPlaying()) return;
      const nowSec = engine.getCurrentTimeSec();
      const s = stateRef.current;
      const endSec = s.loopEnabled ? s.loopEndSec : getProjectEndSeconds(s);

      if (nowSec >= endSec) {
        if (s.loopEnabled) {
          setCurrentTimeSec(s.loopStartSec);
          void engine.startPlayback(s, s.loopStartSec);
        } else {
          engine.stop();
          setIsPlaying(false);
          setCurrentTimeSec(endSec);
          setMasterLevel(0);
          setTrackLevels({});
          return;
        }
      } else {
        setCurrentTimeSec(nowSec);
        setMasterLevel(engine.getMasterLevel());
        setTrackLevels(engine.getTrackLevels());
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [isPlaying]);

  const handleTogglePlay = useCallback(async () => {
    const engine = engineRef.current;
    if (!engine) return;
    if (isPlaying) {
      engine.stop();
      setIsPlaying(false);
      setMasterLevel(0);
      setTrackLevels({});
      return;
    }
    const startAt = currentTimeSec >= totalDurationSec - 0.1 ? 0 : currentTimeSec;
    setCurrentTimeSec(startAt);
    await engine.startPlayback(stateRef.current, startAt);
    setIsPlaying(true);
  }, [currentTimeSec, isPlaying, totalDurationSec]);

  const handleScrub = useCallback(
    (sec: number) => {
      const clamped = Math.max(0, sec);
      setCurrentTimeSec(clamped);
      if (isPlaying && engineRef.current) {
        void engineRef.current.startPlayback(stateRef.current, clamped);
      }
    },
    [isPlaying],
  );

  // Keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;
      if (isEditable) return;

      if (e.code === 'Space') {
        e.preventDefault();
        void handleTogglePlay();
      } else if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleRedo, handleTogglePlay, handleUndo]);

  // Track CRUD & Controls
  const handleAddTrack = useCallback(
    (kind: TrackKind) => {
      const meta = TRACK_KIND_META[kind];
      const count = stateRef.current.tracks.filter((t) => t.kind === kind).length + 1;
      const newTrack: DawTrack = {
        id: createId('trk'),
        name: count > 1 ? `${meta.defaultName} ${count}` : meta.defaultName,
        kind,
        color: meta.color,
        volumeDb: -3.0,
        pan: 0,
        muted: false,
        solo: false,
        armed: false,
        sampleRate: 48000,
        bitDepth: '32-bit float',
        fx: createDefaultFx(),
        eq: createDefaultProEq('default'),
      };
      commitState((prev) => ({ ...prev, tracks: [...prev.tracks, newTrack] }));
      setSelectedTrackId(newTrack.id);
    },
    [commitState],
  );

  const handleDeleteTrack = useCallback(
    (trackId: string) => {
      commitState((prev) => {
        if (prev.tracks.length <= 1) return prev;
        const nextTracks = prev.tracks.filter((t) => t.id !== trackId);
        const nextClips = prev.clips.filter((c) => c.trackId !== trackId);
        return { ...prev, tracks: nextTracks, clips: nextClips };
      });
      if (selectedTrackId === trackId) {
        const remaining = stateRef.current.tracks.filter((t) => t.id !== trackId);
        setSelectedTrackId(remaining[0]?.id ?? null);
      }
    },
    [commitState, selectedTrackId],
  );

  const handleMoveTrack = useCallback(
    (trackId: string, dir: -1 | 1) => {
      commitState((prev) => {
        const idx = prev.tracks.findIndex((t) => t.id === trackId);
        const nextIdx = idx + dir;
        if (idx < 0 || nextIdx < 0 || nextIdx >= prev.tracks.length) return prev;
        const copy = [...prev.tracks];
        const [item] = copy.splice(idx, 1);
        copy.splice(nextIdx, 0, item);
        return { ...prev, tracks: copy };
      });
    },
    [commitState],
  );

  const updateTrack = useCallback(
    (trackId: string, updater: (t: DawTrack) => DawTrack, recordUndo = true) => {
      commitState(
        (prev) => ({
          ...prev,
          tracks: prev.tracks.map((t) => (t.id === trackId ? updater(t) : t)),
        }),
        recordUndo,
      );
    },
    [commitState],
  );

  // Clip Editing: Split, Duplicate, Delete, Move
  const handleSplitAtPlayhead = useCallback(() => {
    if (!selectedClipId) return;
    const clip = stateRef.current.clips.find((c) => c.id === selectedClipId);
    if (!clip) return;
    const splitAt = currentTimeSec;
    if (splitAt <= clip.startSec + 0.25 || splitAt >= clip.startSec + clip.durationSec - 0.25) {
      return;
    }
    const leftDur = Number((splitAt - clip.startSec).toFixed(3));
    const rightDur = Number((clip.durationSec - leftDur).toFixed(3));
    const ratio = leftDur / clip.durationSec;
    const splitPeakIdx = Math.max(4, Math.min(clip.peaks.length - 4, Math.round(clip.peaks.length * ratio)));

    const leftClip: AudioClip = {
      ...clip,
      durationSec: leftDur,
      peaks: clip.peaks.slice(0, splitPeakIdx),
    };
    const rightClip: AudioClip = {
      ...clip,
      id: createId('clip'),
      name: `${clip.name.replace(/\.wav$/i, '')}_2.wav`,
      startSec: splitAt,
      durationSec: rightDur,
      trimOffsetSec: clip.trimOffsetSec + leftDur,
      peaks: clip.peaks.slice(splitPeakIdx),
    };

    commitState((prev) => ({
      ...prev,
      clips: prev.clips.flatMap((c) => (c.id === clip.id ? [leftClip, rightClip] : [c])),
    }));
    setSelectedClipId(rightClip.id);
  }, [commitState, currentTimeSec, selectedClipId]);

  const handleDuplicateClip = useCallback(() => {
    if (!selectedClipId) return;
    const clip = stateRef.current.clips.find((c) => c.id === selectedClipId);
    if (!clip) return;
    const copy: AudioClip = {
      ...clip,
      id: createId('clip'),
      name: `${clip.name.replace(/\.wav$/i, '')}_copy.wav`,
      startSec: Number((clip.startSec + clip.durationSec + 0.5).toFixed(2)),
    };
    commitState((prev) => ({ ...prev, clips: [...prev.clips, copy] }));
    setSelectedClipId(copy.id);
  }, [commitState, selectedClipId]);

  const handleDeleteClip = useCallback(() => {
    if (!selectedClipId) return;
    commitState((prev) => ({
      ...prev,
      clips: prev.clips.filter((c) => c.id !== selectedClipId),
    }));
    setSelectedClipId(null);
  }, [commitState, selectedClipId]);

  const handleMoveClip = useCallback(
    (clipId: string, nextStartSec: number) => {
      commitState(
        (prev) => ({
          ...prev,
          clips: prev.clips.map((c) =>
            c.id === clipId ? { ...c, startSec: Math.max(0, nextStartSec) } : c,
          ),
        }),
        false,
      );
    },
    [commitState],
  );

  // Import Audio Files
  const handleImportFiles = useCallback(
    async (files: FileList) => {
      const ctx = engineRef.current?.ensureContext();
      if (!ctx) return;
      for (const file of Array.from(files)) {
        try {
          const decoded = await decodeBlobToAudioBuffer(file, ctx);
          const peaks = extractWaveformPeaks(decoded, 96);
          const assetId = createId('asset');
          await saveAudioAsset(
            {
              id: assetId,
              name: file.name,
              mime: file.type || 'audio/wav',
              blob: file,
              durationSec: decoded.duration,
              peaks,
              updatedAt: Date.now(),
            },
            decoded,
          );

          const libItem: LibraryAssetItem = {
            id: createId('lib'),
            name: file.name,
            assetId,
            category: 'Imported',
            durationSec: decoded.duration,
            bpm: stateRef.current.bpm,
            color: '#22d3ee',
            peaks,
            createdAt: Date.now(),
          };

          const targetTrackId = selectedTrack?.id ?? stateRef.current.tracks[0]?.id;
          const targetTrack = stateRef.current.tracks.find((t) => t.id === targetTrackId);
          const newClip: AudioClip = {
            id: createId('clip'),
            trackId: targetTrackId ?? 'trk-vocal',
            name: file.name,
            assetId,
            startSec: Number(currentTimeSec.toFixed(2)),
            durationSec: Number(decoded.duration.toFixed(2)),
            trimOffsetSec: 0,
            sourceDurationSec: Number(decoded.duration.toFixed(2)),
            gainDb: 0,
            color: targetTrack?.color ?? '#22d3ee',
            peaks,
          };

          commitState((prev) => ({
            ...prev,
            library: [libItem, ...prev.library],
            clips: [...prev.clips, newClip],
          }));
          setSelectedClipId(newClip.id);
        } catch {
          // Ignore unsupported audio file cleanly
        }
      }
    },
    [commitState, currentTimeSec, selectedTrack],
  );

  // Receive audio stem handoff from /cut (?handoff=<id>)
  const handoffIdParam = searchParams.get('handoff');
  useEffect(() => {
    if (!handoffIdParam || consumedHandoffIdRef.current === handoffIdParam) return;
    consumedHandoffIdRef.current = handoffIdParam;
    void (async () => {
      const payload = await consumeStudioHandoff(handoffIdParam);
      if (payload) {
        const file = handoffPayloadToFile(payload);
        const dt = new DataTransfer();
        dt.items.add(file);
        await handleImportFiles(dt.files);
      }
      const next = new URLSearchParams(searchParams);
      next.delete('handoff');
      setSearchParams(next, { replace: true });
    })();
  }, [handoffIdParam, searchParams, setSearchParams, handleImportFiles]);

  // Add Procedural Sample from Library
  const handleAddProceduralToTimeline = useCallback(
    async (sound: ProceduralSoundMeta) => {
      const res = await ensureProceduralSoundAsset(sound.id, stateRef.current.bpm);
      const targetTrack = selectedTrack ?? stateRef.current.tracks[0];
      if (!targetTrack) return;
      const newClip: AudioClip = {
        id: createId('clip'),
        trackId: targetTrack.id,
        name: `${sound.name}.wav`,
        assetId: sound.id,
        startSec: Number(currentTimeSec.toFixed(2)),
        durationSec: sound.durationSec,
        trimOffsetSec: 0,
        sourceDurationSec: sound.durationSec,
        gainDb: 0,
        color: targetTrack.color,
        peaks: res.peaks,
      };
      commitState((prev) => ({ ...prev, clips: [...prev.clips, newClip] }));
      setSelectedClipId(newClip.id);
    },
    [commitState, currentTimeSec, selectedTrack],
  );

  const handleAddLibraryItemToTimeline = useCallback(
    (item: LibraryAssetItem) => {
      const targetTrack = selectedTrack ?? stateRef.current.tracks[0];
      if (!targetTrack) return;
      const newClip: AudioClip = {
        id: createId('clip'),
        trackId: targetTrack.id,
        name: item.name,
        assetId: item.assetId,
        startSec: Number(currentTimeSec.toFixed(2)),
        durationSec: item.durationSec,
        trimOffsetSec: 0,
        sourceDurationSec: item.durationSec,
        gainDb: 0,
        color: targetTrack.color,
        peaks: item.peaks,
      };
      commitState((prev) => ({ ...prev, clips: [...prev.clips, newClip] }));
      setSelectedClipId(newClip.id);
    },
    [commitState, currentTimeSec, selectedTrack],
  );

  // Real Mic Recording directly onto a new Vocal track
  const stopMicRecording = useCallback(() => {
    if (recordTimerRef.current !== null) {
      window.clearInterval(recordTimerRef.current);
      recordTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    mediaStreamRef.current = null;
    if (micCtxRef.current) {
      void micCtxRef.current.close().catch(() => {});
      micCtxRef.current = null;
    }
    micAnalyserRef.current = null;
    setIsRecording(false);
    setMicLevel(0);
  }, []);

  const startMicRecording = useCallback(async () => {
    setRecordError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setRecordError('Microphone recording is not supported in this browser.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;

      // Live input meter
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (AudioCtx) {
        const mCtx = new AudioCtx();
        micCtxRef.current = mCtx;
        const src = mCtx.createMediaStreamSource(stream);
        const analyser = mCtx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        micAnalyserRef.current = analyser;
      }

      const recorder = new MediaRecorder(stream);
      recordChunksRef.current = [];
      recorder.ondataavailable = (ev) => {
        if (ev.data.size > 0) recordChunksRef.current.push(ev.data);
      };
      recorder.onstop = async () => {
        const blob = new Blob(recordChunksRef.current, {
          type: recorder.mimeType || 'audio/webm',
        });
        const ctx = engineRef.current?.ensureContext();
        if (!ctx || blob.size === 0) return;
        try {
          const decoded = await decodeBlobToAudioBuffer(blob, ctx);
          const peaks = extractWaveformPeaks(decoded, 96);
          const assetId = createId('rec');
          const recCount =
            stateRef.current.tracks.filter((t) => t.kind === 'vocal').length + 1;
          const clipName = `Mic_Take_${recCount}.wav`;
          await saveAudioAsset(
            {
              id: assetId,
              name: clipName,
              mime: blob.type || 'audio/webm',
              blob,
              durationSec: decoded.duration,
              peaks,
              updatedAt: Date.now(),
            },
            decoded,
          );

          const newTrack: DawTrack = {
            id: createId('trk'),
            name: `Vocal Take ${recCount}`,
            kind: 'vocal',
            color: TRACK_KIND_META.vocal.color,
            volumeDb: -2.0,
            pan: 0,
            muted: false,
            solo: false,
            armed: false,
            sampleRate: decoded.sampleRate,
            bitDepth: '32-bit float',
            fx: createDefaultFx({ reverbMix: 0.14, compAmount: 0.3 }),
            eq: createDefaultProEq('vocal-clarity'),
          };
          const newClip: AudioClip = {
            id: createId('clip'),
            trackId: newTrack.id,
            name: clipName,
            assetId,
            startSec: Number(currentTimeSec.toFixed(2)),
            durationSec: Math.max(0.5, Number(decoded.duration.toFixed(2))),
            trimOffsetSec: 0,
            sourceDurationSec: Math.max(0.5, Number(decoded.duration.toFixed(2))),
            gainDb: 0,
            color: newTrack.color,
            peaks,
          };
          const libItem: LibraryAssetItem = {
            id: createId('lib'),
            name: clipName,
            assetId,
            category: 'Recorded',
            durationSec: newClip.durationSec,
            bpm: stateRef.current.bpm,
            color: newTrack.color,
            peaks,
            createdAt: Date.now(),
          };
          commitState((prev) => ({
            ...prev,
            tracks: [...prev.tracks, newTrack],
            clips: [...prev.clips, newClip],
            library: [libItem, ...prev.library],
          }));
          setSelectedTrackId(newTrack.id);
          setSelectedClipId(newClip.id);
          setActiveTab('tracks');
        } catch {
          setRecordError('Could not decode recorded audio clip.');
        }
      };

      mediaRecorderRef.current = recorder;
      recorder.start();
      recordStartRef.current = performance.now();
      setIsRecording(true);
      setRecordingSec(0);

      const meterData = new Float32Array(256);
      recordTimerRef.current = window.setInterval(() => {
        setRecordingSec((performance.now() - recordStartRef.current) / 1000);
        if (micAnalyserRef.current) {
          micAnalyserRef.current.getFloatTimeDomainData(meterData);
          let sum = 0;
          for (let i = 0; i < meterData.length; i += 1) {
            sum += meterData[i] * meterData[i];
          }
          setMicLevel(Math.min(1, Math.sqrt(sum / meterData.length) * 4));
        }
      }, 60);
    } catch (err) {
      setRecordError(
        err instanceof Error ? err.message : 'Microphone access denied.',
      );
    }
  }, [commitState, currentTimeSec]);

  const handleNewSession = useCallback(() => {
    engineRef.current?.stop();
    setIsPlaying(false);
    setCurrentTimeSec(0);
    const fresh = createDefaultAudioProjectState();
    setProjectName('Untitled Session');
    setProjectData(fresh);
    setUndoStack([]);
    setRedoStack([]);
    setSelectedTrackId(fresh.tracks[0]?.id ?? null);
    setSelectedClipId(fresh.clips[0]?.id ?? null);
    setActiveTab('tracks');
  }, [setProjectData, setProjectName]);

  const handleManualSave = useCallback(() => {
    setProjectData((prev) => ({ ...normalizeAudioProjectState(prev) }));
    setSaveToast('Saved');
    window.setTimeout(() => setSaveToast(null), 1600);
  }, [setProjectData]);

  // Active Pro EQ config (Track or Master)
  const activeEq: ProEqConfig =
    eqTargetMode === 'master' || !selectedTrack ? state.masterEq : selectedTrack.eq;

  const handleUpdateActiveEq = useCallback(
    (nextEq: ProEqConfig) => {
      if (eqTargetMode === 'master' || !selectedTrack) {
        commitState((prev) => ({ ...prev, masterEq: nextEq }), false);
      } else {
        updateTrack(selectedTrack.id, (t) => ({ ...t, eq: nextEq }), false);
      }
    },
    [commitState, eqTargetMode, selectedTrack, updateTrack],
  );

  const saveLabel = saveToast ?? (saveStatus === 'saving' ? 'Saving…' : 'Save');

  return (
    <div id="audio-studio-root" className={`audio-studio-shell ${theme}`} data-theme={theme}>
      {/* Top Bar (52px, single row) */}
      <AudioTopBar
        sessionTitle={projectName}
        onChangeSessionTitle={setProjectName}
        onBackToStudioHome={() => navigate('/')}
        onNewSession={handleNewSession}
        canUndo={undoStack.length > 0}
        canRedo={redoStack.length > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onSave={handleManualSave}
        saveLabel={saveLabel}
        onOpenExport={() => setExportOpen(true)}
        theme={theme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
      />

      {/* Main Workspace: Slim Left Icon Rail + Optional Drawer / EQ / Mixer + Timeline + Right Track Details */}
      <div className="audio-workspace-body">
        <AudioIconRail
          activeTab={activeTab}
          trackCount={state.tracks.length}
          isRecording={isRecording}
          onSelectTab={(tab) => {
            if (tab === 'eq') {
              setEqTargetMode(selectedTrack ? 'track' : 'master');
            }
            setActiveTab((prev) => (prev === tab && tab !== 'tracks' ? 'tracks' : tab));
          }}
        />

        {/* Contextual Left Drawers (Library / Record / Effects) */}
        {activeTab === 'library' && (
          <LibraryDrawer
            library={state.library}
            onImportFiles={(files) => void handleImportFiles(files)}
            onAuditionAsset={(assetId) =>
              void engineRef.current?.auditionAsset(assetId, state.bpm)
            }
            onAddProceduralToTimeline={(sound) => void handleAddProceduralToTimeline(sound)}
            onAddLibraryItemToTimeline={handleAddLibraryItemToTimeline}
            onClose={() => setActiveTab('tracks')}
          />
        )}

        {activeTab === 'record' && (
          <RecordDrawer
            isRecording={isRecording}
            recordingSec={recordingSec}
            micLevel={micLevel}
            recordError={recordError}
            onStartRecord={() => void startMicRecording()}
            onStopRecord={stopMicRecording}
            onClose={() => setActiveTab('tracks')}
          />
        )}

        {activeTab === 'effects' && (
          <EffectsDrawer
            track={selectedTrack}
            onChangeFx={(patch) => {
              if (!selectedTrack) return;
              updateTrack(selectedTrack.id, (t) => ({ ...t, fx: { ...t.fx, ...patch } }), false);
            }}
            onResetFx={() => {
              if (!selectedTrack) return;
              updateTrack(selectedTrack.id, (t) => ({ ...t, fx: createDefaultFx() }));
            }}
            onClose={() => setActiveTab('tracks')}
          />
        )}

        {/* Center Area: Pro EQ Editor, Mixer Console, or Multi-Track Timeline */}
        <main className="audio-center-stage">
          {activeTab === 'eq' ? (
            <ProEqEditor
              eq={activeEq}
              targetLabel={selectedTrack?.name ?? 'Track'}
              targetMode={eqTargetMode}
              onChangeTargetMode={setEqTargetMode}
              onChangeEq={handleUpdateActiveEq}
              onClose={() => setActiveTab('tracks')}
              engine={engineRef.current}
              analyserTarget={
                eqTargetMode === 'master' || !selectedTrack ? 'master' : selectedTrack.id
              }
              theme={theme}
            />
          ) : activeTab === 'mixer' ? (
            <MixerView
              tracks={state.tracks}
              selectedTrackId={selectedTrack?.id ?? null}
              trackLevels={trackLevels}
              masterVolumeDb={state.masterVolumeDb}
              masterLevel={masterLevel}
              onSelectTrack={(id) => {
                setSelectedTrackId(id);
              }}
              onToggleMute={(id) => updateTrack(id, (t) => ({ ...t, muted: !t.muted }))}
              onToggleSolo={(id) => updateTrack(id, (t) => ({ ...t, solo: !t.solo }))}
              onChangeTrackVolume={(id, volumeDb) =>
                updateTrack(id, (t) => ({ ...t, volumeDb }), false)
              }
              onChangeTrackPan={(id, pan) => updateTrack(id, (t) => ({ ...t, pan }), false)}
              onChangeMasterVolume={(db) =>
                commitState((prev) => ({ ...prev, masterVolumeDb: db }), false)
              }
              onClose={() => setActiveTab('tracks')}
            />
          ) : (
            <TimelineWorkspace
              tracks={state.tracks}
              clips={state.clips}
              selectedTrackId={selectedTrack?.id ?? null}
              selectedClipId={selectedClipId}
              currentTimeSec={currentTimeSec}
              totalDurationSec={totalDurationSec}
              zoomPxPerSec={state.zoomPxPerSec}
              snapEnabled={state.snapEnabled}
              bpm={state.bpm}
              trackLevels={trackLevels}
              isRecording={isRecording}
              onSelectTrack={(id) => {
                setSelectedTrackId(id);
                if (window.innerWidth >= 1024) setDetailsOpen(true);
              }}
              onSelectClip={(clipId, trackId) => {
                setSelectedClipId(clipId);
                setSelectedTrackId(trackId);
                if (window.innerWidth >= 1024) setDetailsOpen(true);
              }}
              onScrub={handleScrub}
              onToggleRecordArm={() => setActiveTab('record')}
              onSplitAtPlayhead={handleSplitAtPlayhead}
              onDuplicateClip={handleDuplicateClip}
              onDeleteClip={handleDeleteClip}
              onAddTrack={handleAddTrack}
              onDeleteTrack={handleDeleteTrack}
              onMoveTrack={handleMoveTrack}
              onRenameTrack={(id, name) => updateTrack(id, (t) => ({ ...t, name }))}
              onToggleMute={(id) => updateTrack(id, (t) => ({ ...t, muted: !t.muted }))}
              onToggleSolo={(id) => updateTrack(id, (t) => ({ ...t, solo: !t.solo }))}
              onChangeTrackVolume={(id, volumeDb) =>
                updateTrack(id, (t) => ({ ...t, volumeDb }), false)
              }
              onMoveClip={handleMoveClip}
              onToggleSnap={() =>
                commitState((prev) => ({ ...prev, snapEnabled: !prev.snapEnabled }), false)
              }
              onChangeZoom={(zoomPxPerSec) =>
                commitState((prev) => ({ ...prev, zoomPxPerSec }), false)
              }
              onOpenTrackEq={(trackId) => {
                setSelectedTrackId(trackId);
                setEqTargetMode('track');
                setActiveTab('eq');
              }}
              onOpenTrackDetailsMobile={(trackId) => {
                setSelectedTrackId(trackId);
                setDetailsOpen(true);
              }}
            />
          )}
        </main>

        {/* Right Panel: Track Details (Desktop sidebar / Mobile slide-up sheet) */}
        {activeTab !== 'eq' && (
          <TrackDetailsPanel
            track={selectedTrack}
            trackClips={selectedTrackClips}
            currentTimeSec={currentTimeSec}
            open={detailsOpen}
            onClose={() => setDetailsOpen(false)}
            onChangeVolume={(volumeDb) => {
              if (!selectedTrack) return;
              updateTrack(selectedTrack.id, (t) => ({ ...t, volumeDb }), false);
            }}
            onChangePan={(pan) => {
              if (!selectedTrack) return;
              updateTrack(selectedTrack.id, (t) => ({ ...t, pan }), false);
            }}
            onChangeFx={(patch) => {
              if (!selectedTrack) return;
              updateTrack(
                selectedTrack.id,
                (t) => ({ ...t, fx: { ...t.fx, ...patch } }),
                false,
              );
            }}
            onOpenProEq={() => {
              setEqTargetMode('track');
              setActiveTab('eq');
            }}
          />
        )}
      </div>

      {/* Bottom Transport Bar */}
      <TransportBar
        sessionTitle={projectName}
        trackCount={state.tracks.length}
        isPlaying={isPlaying}
        isRecording={isRecording}
        currentTimeSec={currentTimeSec}
        totalDurationSec={totalDurationSec}
        loopEnabled={state.loopEnabled}
        metronomeEnabled={state.metronomeEnabled}
        zoomPxPerSec={state.zoomPxPerSec}
        bpm={state.bpm}
        musicalKey={state.musicalKey}
        masterVolumeDb={state.masterVolumeDb}
        masterLevel={masterLevel}
        onTogglePlay={() => void handleTogglePlay()}
        onSkipStart={() => handleScrub(0)}
        onSkipEnd={() => handleScrub(totalDurationSec)}
        onToggleLoop={() =>
          commitState((prev) => ({ ...prev, loopEnabled: !prev.loopEnabled }), false)
        }
        onToggleMetronome={() =>
          commitState(
            (prev) => ({ ...prev, metronomeEnabled: !prev.metronomeEnabled }),
            false,
          )
        }
        onChangeZoom={(zoomPxPerSec) =>
          commitState((prev) => ({ ...prev, zoomPxPerSec }), false)
        }
        onChangeBpm={(bpm) => commitState((prev) => ({ ...prev, bpm }), false)}
        onChangeKey={(musicalKey: MusicalKey) =>
          commitState((prev) => ({ ...prev, musicalKey }), false)
        }
        onChangeMasterVolumeDb={(masterVolumeDb) =>
          commitState((prev) => ({ ...prev, masterVolumeDb }), false)
        }
      />

      {/* Export Modal */}
      {exportOpen && (
        <Suspense fallback={null}>
          <AudioExportModal
            open={exportOpen}
            sessionTitle={projectName}
            state={state}
            onClose={() => setExportOpen(false)}
          />
        </Suspense>
      )}
    </div>
  );
}
