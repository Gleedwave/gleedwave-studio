import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useLayoutEffect,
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
  listCustomIrs,
  listCustomWorklets,
  loadCustomImpulseResponseFile,
  loadSandboxedAudioWorkletFile,
} from '../audio/dspProcessors';
import {
  exportSessionAudio,
  slugifyFilename,
  triggerDownloadBlob,
} from '../audio/audioExporter';
import {
  loadActiveSessionFromIdb,
  parseAudioProjectBundle,
  saveActiveSessionToIdb,
  saveAudioProjectWithDriveFallback,
  type PersistedAudioSession,
} from '../audio/sessionPersistence';
import {
  getR2SoundClipById,
  type R2SoundClipMeta,
} from '../audio/soundLibraryClient';
import {
  isRnnoiseWasmLoaded,
  loadRnnoiseWasmModule,
} from '../audio/rnnoiseEngine';
import {
  TRACK_KIND_META,
  createDefaultAudioProjectState,
  createDefaultFx,
  createDefaultProEq,
  createId,
  generateSeededPeaks,
  normalizeAudioProjectState,
  type AudioClip,
  type AudioRailTab,
  type AudioStudioProjectState,
  type AutomationParam,
  type AutomationPoint,
  type DawTrack,
  type EditMode,
  type FxInsertId,
  type GridResolution,
  type LibraryAssetItem,
  type MidiNote,
  type MixerInsertPluginId,
  type MusicalKey,
  type ProEqConfig,
  type SpatialPosition,
  type SpectralHealRegion,
  type TimelineMarker,
  type TrackKind,
  type TrackTake,
} from '../audio/types';
import { AudioDawEngine, getProjectEndSeconds } from '../audio/webAudioEngine';
import { CloudUpload, Download, FolderOpen, Save, Sliders, X } from 'lucide-react';
import { AudioIconRail, type HybridDrawerTab } from '../audio/components/AudioIconRail';
import {
  EffectsDrawer,
  LibraryDrawer,
  RecordDrawer,
} from '../audio/components/AudioSideDrawers';
import { AudioTopBar, type AudioViewMode } from '../audio/components/AudioTopBar';
import { ClipsPanel } from '../audio/components/ClipsPanel';
import {
  EditBottomDock,
  type BottomDockTab,
} from '../audio/components/EditBottomDock';
import { ProEqEditor } from '../audio/components/ProEqEditor';
import { ProMixerView } from '../audio/components/ProMixerView';
import { SpatialRendererPanel } from '../audio/components/SpatialRendererPanel';
import { HybridDawStage } from '../audio/components/HybridDawStage';
import { TimelineWorkspace } from '../audio/components/TimelineWorkspace';
import {
  TrackDetailsPanel,
  type EnhanceVoiceLoadState,
} from '../audio/components/TrackDetailsPanel';
import { TransportBar } from '../audio/components/TransportBar';
import { AudioVisualizer, type VisualizerPresetId } from '../components/audio/AudioVisualizer';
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
    schemaVersion: 4,
    normalize: normalizeAudioProjectState,
    getSummary: (raw) => {
      const s = normalizeAudioProjectState(raw);
      return `${s.bpm} BPM · ${s.musicalKey} · ${s.tracks.length} tracks`;
    },
  });

  const state = useMemo(() => normalizeAudioProjectState(rawState), [rawState]);
  const stateRef = useRef(state);
  const projectNameRef = useRef(projectName);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);
  useEffect(() => {
    projectNameRef.current = projectName;
  }, [projectName]);

  const [visualizerPreset, setVisualizerPreset] = useState<VisualizerPresetId>('cyan-pulse');
  const [pendingRestoreSession, setPendingRestoreSession] = useState<PersistedAudioSession | null>(null);
  const [inlineToast, setInlineToast] = useState<{ message: string; kind: 'info' | 'error' } | null>(null);
  const [exportProgressLabel, setExportProgressLabel] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const inlineToastTimerRef = useRef<number | null>(null);

  const showInlineToast = useCallback((message: string, kind: 'info' | 'error' = 'info') => {
    setInlineToast({ message, kind });
    if (inlineToastTimerRef.current !== null) {
      window.clearTimeout(inlineToastTimerRef.current);
    }
    inlineToastTimerRef.current = window.setTimeout(() => {
      setInlineToast(null);
      inlineToastTimerRef.current = null;
    }, 4200);
  }, []);

  // Check IndexedDB once on mount: restore visualizer preference immediately and offer non-blocking session restore banner
  const idbHydratedRef = useRef(false);
  const idbAutosaveReadyRef = useRef(false);
  useEffect(() => {
    if (idbHydratedRef.current) return;
    idbHydratedRef.current = true;
    void loadActiveSessionFromIdb().then((saved) => {
      if (saved?.preferences?.visualizerPreset) {
        setVisualizerPreset(saved.preferences.visualizerPreset as VisualizerPresetId);
      }
      if (saved && saved.state.tracks.length > 0) {
        setPendingRestoreSession(saved);
      }
      window.setTimeout(() => {
        idbAutosaveReadyRef.current = true;
      }, 600);
    });
  }, []);

  const handleRestoreSavedSession = useCallback(() => {
    if (!pendingRestoreSession) return;
    setProjectName(pendingRestoreSession.projectName);
    setProjectData(pendingRestoreSession.state);
    if (pendingRestoreSession.preferences?.visualizerPreset) {
      setVisualizerPreset(pendingRestoreSession.preferences.visualizerPreset as VisualizerPresetId);
    }
    setPendingRestoreSession(null);
    showInlineToast(`Restored "${pendingRestoreSession.projectName}"`, 'info');
  }, [pendingRestoreSession, setProjectData, setProjectName, showInlineToast]);

  const handleDismissSavedSession = useCallback(() => {
    setPendingRestoreSession(null);
  }, []);

  // Default to Dark Obsidian (#0D0F14) with Light mode toggle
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

  // History Stacks (labeled for Undo History dock rollback)
  interface HistoryEntry {
    id: string;
    label: string;
    timestamp: number;
    state: AudioStudioProjectState;
  }
  const [undoStack, setUndoStack] = useState<HistoryEntry[]>([]);
  const [redoStack, setRedoStack] = useState<HistoryEntry[]>([]);

  const commitState = useCallback(
    (
      updater: (prev: AudioStudioProjectState) => AudioStudioProjectState,
      recordUndo = true,
      label = 'Edit Session',
    ) => {
      setProjectData((prevRaw) => {
        const prev = normalizeAudioProjectState(prevRaw);
        const next = updater(prev);
        if (recordUndo) {
          setUndoStack((hist) => [
            ...hist.slice(-(MAX_HISTORY - 1)),
            { id: createId('hist'), label, timestamp: Date.now(), state: prev },
          ]);
          setRedoStack([]);
        }
        return next;
      });
    },
    [setProjectData],
  );

  const handleUndo = useCallback(() => {
    if (wasmActiveRef.current) {
      void soundcraftBridgeRef.current?.scUndo();
    }
    setUndoStack((hist) => {
      if (hist.length === 0) return hist;
      const previous = hist[hist.length - 1];
      setRedoStack((r) => [
        ...r,
        { id: createId('redo'), label: previous.label, timestamp: Date.now(), state: stateRef.current },
      ]);
      setProjectData(previous.state);
      return hist.slice(0, -1);
    });
  }, [setProjectData]);

  const handleRedo = useCallback(() => {
    if (wasmActiveRef.current) {
      void soundcraftBridgeRef.current?.scRedo();
    }
    setRedoStack((hist) => {
      if (hist.length === 0) return hist;
      const next = hist[hist.length - 1];
      setUndoStack((u) => [
        ...u,
        { id: createId('hist'), label: next.label, timestamp: Date.now(), state: stateRef.current },
      ]);
      setProjectData(next.state);
      return hist.slice(0, -1);
    });
  }, [setProjectData]);

  const handleRollbackToHistoryIndex = useCallback(
    (index: number) => {
      setUndoStack((hist) => {
        const entry = hist[index];
        if (!entry) return hist;
        setRedoStack((r) => [
          ...r,
          { id: createId('redo'), label: 'Before Rollback', timestamp: Date.now(), state: stateRef.current },
        ]);
        setProjectData(entry.state);
        return hist.slice(0, index);
      });
    },
    [setProjectData],
  );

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
  const [clipsPanelOpen, setClipsPanelOpen] = useState<boolean>(false);
  const [enhanceVoiceStatus, setEnhanceVoiceStatus] = useState<EnhanceVoiceLoadState>(() =>
    isRnnoiseWasmLoaded() ? 'ready' : 'idle',
  );
  const [bottomDockOpen, setBottomDockOpen] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 1024 : false,
  );
  const [bottomDockTab, setBottomDockTab] = useState<BottomDockTab>('midi');
  const [bottomDockHeight, setBottomDockHeight] = useState<number>(224);
  const [eqTargetMode, setEqTargetMode] = useState<'track' | 'master'>('track');
  const [exportOpen, setExportOpen] = useState(false);
  const [saveToast, setSaveToast] = useState<string | null>(null);
  const [auditioningId, setAuditioningId] = useState<string | null>(null);
  const [pluginStatus, setPluginStatus] = useState<string | null>(null);
  const [customIrs, setCustomIrs] = useState<{ id: string; name: string }[]>(() => listCustomIrs());
  const [customWorklets, setCustomWorklets] = useState<
    { id: string; name: string; processorName: string }[]
  >(() => listCustomWorklets());

  // Playback State
  const engineRef = useRef<AudioDawEngine | null>(null);
  if (!engineRef.current) {
    engineRef.current = new AudioDawEngine();
  }
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [masterLevel, setMasterLevel] = useState(0);
  const [masterStereoLevel, setMasterStereoLevel] = useState<{ l: number; r: number }>({ l: 0, r: 0 });
  const [masterLoudness, setMasterLoudness] = useState({ lufs: -60, truePeakDb: -60 });
  const [trackLevels, setTrackLevels] = useState<Record<string, number>>({});
  const [trackStereoLevels, setTrackStereoLevels] = useState<
    Record<string, { l: number; r: number }>
  >({});
  const [mixerFocusSeq, setMixerFocusSeq] = useState(0);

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

  const selectedTrack = useMemo(
    () => state.tracks.find((t) => t.id === selectedTrackId) ?? state.tracks[0] ?? null,
    [state.tracks, selectedTrackId],
  );

  const selectedClip = useMemo(
    () => state.clips.find((c) => c.id === selectedClipId) ?? null,
    [state.clips, selectedClipId],
  );

  const selectedTrackClips = useMemo(
    () => (selectedTrack ? state.clips.filter((c) => c.trackId === selectedTrack.id) : []),
    [state.clips, selectedTrack],
  );

  const totalDurationSec = useMemo(() => getProjectEndSeconds(state), [state]);

  // Live sync Web Audio DSP parameters while playing
  useEffect(() => {
    engineRef.current?.syncLiveState(state);
  }, [state]);

  // SoundCraft WASM Engine & 3-Mode Workspace ('hybrid' default | 'native' | 'react')
  const [viewMode, setViewMode] = useState<AudioViewMode>('hybrid');
  const engineMode: 'wasm' | 'react' = viewMode === 'react' ? 'react' : 'wasm';
  const [wasmStatus, setWasmStatus] = useState<'idle' | 'loading' | 'ready' | 'fallback'>('idle');
  const [wasmLoadLabel, setWasmLoadLabel] = useState<string | null>(null);
  const [scDirty, setScDirty] = useState(false);
  const [scPlaying, setScPlaying] = useState(false);
  const [scTrackCount, setScTrackCount] = useState<number | null>(null);
  const [scBpm, setScBpm] = useState<number | null>(null);
  const [hybridDrawer, setHybridDrawer] = useState<HybridDrawerTab | null>(null);
  const [visualizerDockOpen, setVisualizerDockOpen] = useState<boolean>(true);
  const [visualizerDockHeight, setVisualizerDockHeight] = useState<number>(208);
  const handleVisualizerResizeStart = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      const startY = e.clientY;
      const origH = visualizerDockHeight;
      const onMove = (ev: PointerEvent) => {
        const dy = startY - ev.clientY;
        setVisualizerDockHeight(Math.max(130, Math.min(360, Math.round(origH + dy))));
      };
      const onUp = () => {
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    [visualizerDockHeight],
  );
  const soundcraftStageRef = useRef<HTMLDivElement | null>(null);
  const soundcraftModRef = useRef<typeof import('../lib/soundcraftWasm') | null>(null);
  const soundcraftBridgeRef = useRef<typeof import('../lib/soundcraftBridge') | null>(null);
  // Native egui canvas is only attached visibly in 'native' mode; in 'hybrid' mode SoundCraft runs headless offscreen
  const showNativeSoundCraftCanvas = viewMode === 'native' && wasmStatus === 'ready';
  const isHybridLayout = viewMode === 'hybrid' && wasmStatus !== 'fallback';
  const effectiveTheme: 'dark' | 'light' = viewMode === 'react' ? theme : 'dark';
  const wasmActiveRef = useRef(false);
  wasmActiveRef.current = engineMode === 'wasm' && wasmStatus === 'ready';

  // Short-debounced IndexedDB auto-save (session + visualizerPreset + engineMode)
  useEffect(() => {
    if (!idbAutosaveReadyRef.current) return;
    const timer = window.setTimeout(() => {
      void saveActiveSessionToIdb(projectNameRef.current, stateRef.current, {
        visualizerPreset,
        engineMode,
      });
    }, 1500);
    return () => window.clearTimeout(timer);
  }, [state, projectName, visualizerPreset, engineMode]);

  useEffect(() => {
    let cancelled = false;
    if (engineMode !== 'wasm') {
      soundcraftModRef.current?.detachSoundCraftCanvas();
      void soundcraftBridgeRef.current?.scPause();
      void soundcraftModRef.current?.suspendSoundCraftAudio();
      setScPlaying(false);
      return;
    }

    setWasmStatus((prev) => (prev === 'ready' ? 'ready' : 'loading'));
    void Promise.all([
      import('../lib/soundcraftWasm'),
      import('../lib/soundcraftBridge'),
    ]).then(async ([mod, bridge]) => {
      if (cancelled) return;
      soundcraftModRef.current = mod;
      soundcraftBridgeRef.current = bridge;
      mod.remountSoundCraftHostIfLoaded();
      const result = await mod.loadSoundCraftWasm({
        onProgress: (label) => {
          if (!cancelled) setWasmLoadLabel(label);
        },
      });
      if (cancelled) return;
      setWasmLoadLabel(null);
      if (result.status === 'ready') {
        const snap = await bridge.refreshSoundCraftSnapshot();
        if (!cancelled && snap) {
          setScDirty(snap.dirty);
          setScPlaying(snap.playing);
          setScTrackCount(snap.tracks.length);
          setScBpm(Math.round(snap.bpm));
        }
      }
      if (!cancelled) {
        setWasmStatus(result.status);
      }
    });

    return () => {
      cancelled = true;
    };
  }, [engineMode]);

  // Mount or detach the native SoundCraft egui canvas inside #soundcraft-ui-stage.
  // Depends on viewMode as well so switching hybrid <-> native cleanly detaches before React swaps parents.
  useLayoutEffect(() => {
    if (!showNativeSoundCraftCanvas) {
      soundcraftModRef.current?.detachSoundCraftCanvas();
      return;
    }
    const stageEl = soundcraftStageRef.current;
    if (!stageEl) return;
    soundcraftModRef.current?.attachSoundCraftCanvas(stageEl);
    return () => {
      soundcraftModRef.current?.detachSoundCraftCanvas();
    };
  }, [showNativeSoundCraftCanvas, viewMode]);

  // Throttled docInspect() sync loop (playhead, dirty flag, playing state) — stops immediately on unmount/toggle
  useEffect(() => {
    if (engineMode !== 'wasm' || wasmStatus !== 'ready') return;
    const bridge = soundcraftBridgeRef.current;
    if (!bridge) return;

    const stopSync = bridge.startSoundCraftSyncLoop((snap) => {
      setScDirty(snap.dirty);
      setScPlaying(snap.playing);
      setScTrackCount(snap.tracks.length);
      setScBpm(Math.round(snap.bpm));
      if (snap.playing) {
        setCurrentTimeSec(snap.positionSec);
      }
    }, 180);

    return () => {
      stopSync();
    };
  }, [engineMode, wasmStatus]);

  const handleChangeViewMode = useCallback(
    (nextMode: AudioViewMode) => {
      setViewMode((prev) => {
        if (prev === nextMode) return prev;
        const label =
          nextMode === 'hybrid'
            ? 'Hybrid Studio mode enabled'
            : nextMode === 'native'
              ? 'Full-bleed Native SoundCraft mode'
              : 'Switched to Fast React UI';
        showInlineToast(label, 'info');
        return nextMode;
      });
    },
    [showInlineToast],
  );

  const handleOpenSoundCraftSession = useCallback(() => {
    void soundcraftModRef.current?.openSoundCraftSessionDialog();
  }, []);

  const handleSaveSoundCraftSession = useCallback(async () => {
    if (!wasmActiveRef.current) {
      showInlineToast('Switch to WASM Ready to save a .scraftz project bundle.', 'error');
      return;
    }
    setExportProgressLabel('Saving .scraftz…');
    try {
      const filename = `${slugifyFilename(projectNameRef.current)}.scraftz`;
      const res = await soundcraftBridgeRef.current?.scSaveSession(filename);
      if (res && res.ok === false) {
        showInlineToast(res.error || 'Could not export .scraftz project.', 'error');
      } else {
        showInlineToast(`Exported ${filename}`, 'info');
      }
    } catch {
      showInlineToast('Failed to export .scraftz project.', 'error');
    } finally {
      setExportProgressLabel(null);
    }
  }, [showInlineToast]);

  const handleExportWavQuick = useCallback(
    async ({ bitDepth, sampleRate }: { bitDepth: 16 | 24; sampleRate: 44100 | 48000 }) => {
      setExportProgressLabel(`Exporting ${bitDepth}-bit WAV…`);
      try {
        const result = await exportSessionAudio(
          stateRef.current,
          {
            format: 'wav',
            bitDepth,
            sampleRate,
          },
          (pct: number) => {
            setExportProgressLabel(`Exporting WAV ${Math.round(pct)}%`);
          },
        );
        const filename = `${slugifyFilename(projectNameRef.current)}-${bitDepth}bit-${sampleRate / 1000}khz.wav`;
        triggerDownloadBlob(result.blob, filename);
        showInlineToast(`Exported ${filename} (${(result.blob.size / (1024 * 1024)).toFixed(2)} MB)`, 'info');
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'WAV export failed';
        showInlineToast(`Export failed: ${msg}`, 'error');
      } finally {
        setExportProgressLabel(null);
      }
    },
    [showInlineToast],
  );

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      engineRef.current?.dispose();
      soundcraftBridgeRef.current?.clearBridgeThrottleTimers();
      soundcraftModRef.current?.unmountSoundCraftRoute();
      if (inlineToastTimerRef.current !== null) {
        window.clearTimeout(inlineToastTimerRef.current);
        inlineToastTimerRef.current = null;
      }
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
          setMasterStereoLevel({ l: 0, r: 0 });
          setMasterLoudness({ lufs: -60, truePeakDb: -60 });
          setTrackLevels({});
          setTrackStereoLevels({});
          return;
        }
      } else {
        setCurrentTimeSec(nowSec);
        setMasterLevel(engine.getMasterLevel());
        setMasterStereoLevel(engine.getMasterStereoLevel());
        setMasterLoudness(engine.getMasterLoudness());
        setTrackLevels(engine.getTrackLevels());
        setTrackStereoLevels(engine.getTrackStereoLevels());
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
      if (wasmActiveRef.current) {
        void soundcraftBridgeRef.current?.scPause();
      }
      engine.stop();
      setIsPlaying(false);
      setMasterLevel(0);
      setMasterStereoLevel({ l: 0, r: 0 });
      setMasterLoudness({ lufs: -60, truePeakDb: -60 });
      setTrackLevels({});
      setTrackStereoLevels({});
      return;
    }
    const startAt = currentTimeSec >= totalDurationSec - 0.1 ? 0 : currentTimeSec;
    setCurrentTimeSec(startAt);
    if (wasmActiveRef.current) {
      engine.stop();
      await soundcraftBridgeRef.current?.scPlay(startAt);
      setIsPlaying(true);
      return;
    }
    await engine.startPlayback(stateRef.current, startAt);
    setIsPlaying(true);
  }, [currentTimeSec, isPlaying, totalDurationSec]);

  const handleScrub = useCallback(
    (sec: number) => {
      const clamped = Math.max(0, sec);
      setCurrentTimeSec(clamped);
      if (wasmActiveRef.current) {
        void soundcraftBridgeRef.current?.scSeek(clamped);
        return;
      }
      if (isPlaying && engineRef.current) {
        void engineRef.current.startPlayback(stateRef.current, clamped);
      }
    },
    [isPlaying],
  );

  const updateTrack = useCallback(
    (trackId: string, updater: (t: DawTrack) => DawTrack, recordUndo = true) => {
      const tracks = stateRef.current.tracks;
      const trackIdx = tracks.findIndex((t) => t.id === trackId);
      const before = trackIdx >= 0 ? tracks[trackIdx] : null;
      const after = before ? updater(before) : null;

      if (wasmActiveRef.current && before && after && trackIdx >= 0) {
        const bridge = soundcraftBridgeRef.current;
        if (bridge) {
          if (after.muted !== before.muted) {
            void bridge.scSetTrackMute(trackIdx, after.muted);
          }
          if (after.solo !== before.solo) {
            void bridge.scSetTrackSolo(trackIdx, after.solo);
          }
          if (after.armed !== before.armed) {
            void bridge.scSetTrackRecordArm(trackIdx, after.armed);
          }
          if (after.name !== before.name) {
            void bridge.scRenameTrack(trackIdx, after.name);
          }
          if (after.volumeDb !== before.volumeDb) {
            bridge.scSetTrackVolumeThrottled(trackIdx, after.volumeDb);
          }
          if (after.pan !== before.pan) {
            bridge.scSetTrackPanThrottled(trackIdx, after.pan);
          }
        }
      }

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

  // Studio DAW Keyboard Shortcuts (disabled inside inputs/textareas/selects and while native SoundCraft egui canvas is mounted)
  useEffect(() => {
    if (showNativeSoundCraftCanvas) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT' ||
        target?.isContentEditable;
      if (isEditable) return;

      const key = e.key.toLowerCase();
      const mod = e.metaKey || e.ctrlKey;

      if (e.code === 'Space' && !mod && !e.altKey) {
        e.preventDefault();
        void handleTogglePlay();
      } else if (mod && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
      } else if (mod && key === 'y') {
        e.preventDefault();
        handleRedo();
      } else if (mod && key === 's') {
        e.preventDefault();
        if (wasmActiveRef.current) {
          void handleSaveSoundCraftSession();
        } else {
          void saveActiveSessionToIdb(projectNameRef.current, stateRef.current, {
            visualizerPreset,
            engineMode,
          });
          showInlineToast('Saved session to offline IndexedDB.', 'info');
        }
      } else if (!mod && !e.altKey && !e.shiftKey && key === 'm') {
        const activeTrack =
          stateRef.current.tracks.find((t) => t.id === selectedTrackId) ??
          stateRef.current.tracks[0];
        if (activeTrack) {
          e.preventDefault();
          updateTrack(activeTrack.id, (t) => ({ ...t, muted: !t.muted }));
        }
      } else if (!mod && !e.altKey && !e.shiftKey && key === 's') {
        const activeTrack =
          stateRef.current.tracks.find((t) => t.id === selectedTrackId) ??
          stateRef.current.tracks[0];
        if (activeTrack) {
          e.preventDefault();
          updateTrack(activeTrack.id, (t) => ({ ...t, solo: !t.solo }));
        }
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    engineMode,
    handleRedo,
    handleSaveSoundCraftSession,
    handleTogglePlay,
    handleUndo,
    selectedTrackId,
    showInlineToast,
    showNativeSoundCraftCanvas,
    updateTrack,
    visualizerPreset,
  ]);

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
        inputMonitor: false,
        inputSource: 'In 1',
        automationMode: 'read',
        spatialMode: 'bed',
        spatialPos: { x: 0, y: 0.8, z: 0 },
        insertSlots: ['eq', null, null, null, null],
        sendSlots: ['bus-reverb', null, null, null, null],
        sampleRate: 48000,
        bitDepth: '32-bit float',
        fx: createDefaultFx(),
        eq: createDefaultProEq('default'),
        sends: { 'bus-reverb': 0.15, 'bus-delay': 0, 'bus-submix': 0 },
        outputBusId: 'master',
        takes: [],
        compSections: [],
        takesExpanded: false,
        automationVisible: false,
        activeAutomationParam: 'volume',
        automation: {},
        spectrumVisible: false,
        spectralRegions: [],
      };
      if (wasmActiveRef.current) {
        void soundcraftBridgeRef.current?.scAddTrack(newTrack.name, kind);
      }
      commitState((prev) => ({ ...prev, tracks: [...prev.tracks, newTrack] }), true, `Add ${newTrack.name}`);
      setSelectedTrackId(newTrack.id);
    },
    [commitState],
  );

  const handleDeleteTrack = useCallback(
    (trackId: string) => {
      const deleteIdx = stateRef.current.tracks.findIndex((t) => t.id === trackId);
      if (wasmActiveRef.current && deleteIdx >= 0 && stateRef.current.tracks.length > 1) {
        void soundcraftBridgeRef.current?.scDeleteTrack(deleteIdx);
      }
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

  const handleToggleTrackArm = useCallback(
    (trackId: string) => {
      commitState((prev) => ({
        ...prev,
        tracks: prev.tracks.map((t) => ({ ...t, armed: t.id === trackId ? !t.armed : false })),
      }));
      setSelectedTrackId(trackId);
    },
    [commitState],
  );

  // Clip Editing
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
    const splitPeakIdx = Math.max(
      4,
      Math.min(clip.peaks.length - 4, Math.round(clip.peaks.length * ratio)),
    );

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

  const handleUpdateClipFades = useCallback(
    (clipId: string, fadeInSec: number, fadeOutSec: number) => {
      commitState(
        (prev) => ({
          ...prev,
          clips: prev.clips.map((c) => (c.id === clipId ? { ...c, fadeInSec, fadeOutSec } : c)),
        }),
        false,
      );
    },
    [commitState],
  );

  const handleUpdateClip = useCallback(
    (clipId: string, patch: Partial<AudioClip>) => {
      commitState(
        (prev) => ({
          ...prev,
          clips: prev.clips.map((c) => (c.id === clipId ? { ...c, ...patch } : c)),
        }),
        false,
      );
    },
    [commitState],
  );

  // Take Lanes & Comping
  const handleAddTakeToTrack = useCallback(
    (trackId: string) => {
      updateTrack(trackId, (t) => {
        const nextNum = t.takes.length + 1;
        const startSec = stateRef.current.punchInEnabled ? stateRef.current.punchInSec : 0;
        const durationSec = stateRef.current.punchInEnabled
          ? Math.max(2, stateRef.current.punchOutSec - stateRef.current.punchInSec)
          : 24;
        const newTake: TrackTake = {
          id: createId('take'),
          name: `Take ${nextNum}`,
          assetId: 'proc-melody-pluck',
          startSec,
          durationSec,
          peaks: generateSeededPeaks(nextNum * 97 + 13, 84, 'vocal'),
          color: t.color,
        };
        return {
          ...t,
          takesExpanded: true,
          takes: [...t.takes, newTake],
        };
      });
    },
    [updateTrack],
  );

  const handleSelectTakeCompRange = useCallback(
    (trackId: string, takeId: string, startSec: number, endSec: number) => {
      updateTrack(trackId, (t) => {
        // Trim or replace overlapping comp sections
        const cleaned = t.compSections.filter(
          (cs) => cs.endSec <= startSec || cs.startSec >= endSec,
        );
        return {
          ...t,
          compSections: [
            ...cleaned,
            { id: createId('comp'), takeId, startSec, endSec },
          ].sort((a, b) => a.startSec - b.startSec),
        };
      });
    },
    [updateTrack],
  );

  const handleBuildCompToTrack = useCallback(
    (trackId: string) => {
      const track = stateRef.current.tracks.find((t) => t.id === trackId);
      if (!track || track.takes.length === 0) return;
      const sections =
        track.compSections.length > 0
          ? track.compSections
          : [
              {
                id: createId('comp'),
                takeId: track.takes[track.takes.length - 1].id,
                startSec: track.takes[track.takes.length - 1].startSec,
                endSec:
                  track.takes[track.takes.length - 1].startSec +
                  track.takes[track.takes.length - 1].durationSec,
              },
            ];

      const compClips: AudioClip[] = sections
        .map((sec, idx): AudioClip | null => {
          const take = track.takes.find((tk) => tk.id === sec.takeId);
          if (!take) return null;
          const dur = Math.max(0.5, Number((sec.endSec - sec.startSec).toFixed(2)));
          return {
            id: createId('clip'),
            trackId,
            name: `Comp_${idx + 1}_${take.name}.wav`,
            assetId: take.assetId,
            startSec: sec.startSec,
            durationSec: dur,
            trimOffsetSec: Math.max(0, sec.startSec - take.startSec),
            sourceDurationSec: take.durationSec,
            gainDb: 0,
            color: track.color,
            peaks: take.peaks,
            fadeInSec: 0.12,
            fadeOutSec: 0.12,
            fadeCurve: 'equal-power',
            warpEnabled: false,
            stretchRatio: 1,
            pitchSemitones: 0,
            autoTuneEnabled: false,
            autoTuneStrength: 0.7,
          };
        })
        .filter((c): c is AudioClip => c !== null);

      if (compClips.length === 0) return;
      commitState((prev) => ({
        ...prev,
        clips: [...prev.clips.filter((c) => c.trackId !== trackId), ...compClips],
      }));
      setSelectedClipId(compClips[0].id);
      setSaveToast('Comp built');
      window.setTimeout(() => setSaveToast(null), 1600);
    },
    [commitState],
  );

  // Import Audio Files (.wav, .mp3, .flac, .ogg, .m4a) & .scraftz sessions (100% client-side)
  const handleImportFiles = useCallback(
    async (files: FileList | File[]) => {
      const fileArr = Array.from(files);
      if (fileArr.length === 0) return;

      const SUPPORTED_AUDIO_EXTS = new Set(['wav', 'mp3', 'flac', 'ogg', 'm4a']);
      const ctx = engineRef.current?.ensureContext();
      let importedCount = 0;

      for (const file of fileArr) {
        const ext = file.name.split('.').pop()?.toLowerCase() ?? '';

        if (ext === 'scraftz' || ext === 'scraft') {
          if (wasmActiveRef.current && soundcraftModRef.current) {
            const sent = soundcraftModRef.current.forwardFileToSoundCraftCanvas(file);
            if (sent) {
              showInlineToast(`Loading SoundCraft session "${file.name}"…`, 'info');
              window.setTimeout(() => {
                void soundcraftBridgeRef.current?.refreshSoundCraftSnapshot();
              }, 300);
            } else {
              void soundcraftBridgeRef.current?.scOpenSession();
            }
          } else {
            showInlineToast('Enable WASM Ready to open .scraftz session files.', 'error');
          }
          continue;
        }

        if (file.name.endsWith('.gleedwave-audio.json') || ext === 'json') {
          try {
            const text = await file.text();
            const { projectName: loadedName, state: loadedState } = parseAudioProjectBundle(text);
            engineRef.current?.stop();
            setIsPlaying(false);
            setProjectName(loadedName);
            setProjectData(loadedState);
            showInlineToast(`Loaded project "${loadedName}"`, 'info');
          } catch {
            showInlineToast(`Could not parse project file "${file.name}".`, 'error');
          }
          continue;
        }

        const isAudioMime = file.type.startsWith('audio/');
        if (!SUPPORTED_AUDIO_EXTS.has(ext) && !isAudioMime) {
          showInlineToast(
            `Unsupported file "${file.name}" — drop .wav, .mp3, .flac, .ogg, .m4a, or .scraftz.`,
            'error',
          );
          continue;
        }

        if (!ctx) {
          showInlineToast('WebAudio context unavailable in this browser.', 'error');
          continue;
        }

        try {
          const decoded = await decodeBlobToAudioBuffer(file, ctx);
          const peaks = extractWaveformPeaks(decoded, 96);
          const assetId = createId('asset');
          await saveAudioAsset(
            {
              id: assetId,
              name: file.name,
              mime: file.type || `audio/${ext || 'wav'}`,
              blob: file,
              durationSec: decoded.duration,
              peaks,
              updatedAt: Date.now(),
            },
            decoded,
          );

          if (wasmActiveRef.current && soundcraftModRef.current) {
            soundcraftModRef.current.forwardFileToSoundCraftCanvas(file);
          }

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
            fadeInSec: 0,
            fadeOutSec: 0,
            fadeCurve: 'equal-power',
            warpEnabled: false,
            stretchRatio: 1,
            pitchSemitones: 0,
            autoTuneEnabled: false,
            autoTuneStrength: 0.7,
          };

          commitState((prev) => ({
            ...prev,
            library: [libItem, ...prev.library],
            clips: [...prev.clips, newClip],
          }));
          setSelectedClipId(newClip.id);
          importedCount += 1;
        } catch {
          showInlineToast(
            `Could not decode "${file.name}" — file may be unsupported or corrupted.`,
            'error',
          );
        }
      }

      if (importedCount > 0) {
        showInlineToast(
          importedCount === 1
            ? `Imported "${fileArr[0]?.name}" onto timeline.`
            : `Imported ${importedCount} audio files onto timeline.`,
          'info',
        );
      }
    },
    [commitState, currentTimeSec, selectedTrack, setProjectData, setProjectName, showInlineToast],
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

  // R2 Sound Library Preview & Add/Drop to Timeline
  const handleAuditionAsset = useCallback(async (assetId: string) => {
    const engine = engineRef.current;
    if (!engine) return;
    setAuditioningId((prev) => (prev === assetId ? null : assetId));
    const started = await engine.auditionAsset(assetId, stateRef.current.bpm, () => {
      setAuditioningId((prev) => (prev === assetId ? null : prev));
    });
    if (!started) {
      setAuditioningId((prev) => (prev === assetId ? null : prev));
    }
  }, []);

  const handleAddR2SoundToTimeline = useCallback(
    (sound: R2SoundClipMeta, targetTrackId?: string, startAtSec?: number) => {
      const targetTrack =
        (targetTrackId
          ? stateRef.current.tracks.find((t) => t.id === targetTrackId)
          : selectedTrack) ?? stateRef.current.tracks[0];
      if (!targetTrack) return;
      const newClip: AudioClip = {
        id: createId('clip'),
        trackId: targetTrack.id,
        name: `${sound.title}.mp3`,
        assetId: sound.id,
        startSec: Number((startAtSec ?? currentTimeSec).toFixed(2)),
        durationSec: sound.durationSec,
        trimOffsetSec: 0,
        sourceDurationSec: sound.durationSec,
        gainDb: 0,
        color: targetTrack.color,
        peaks: sound.peaks,
        fadeInSec: 0.05,
        fadeOutSec: 0.05,
        fadeCurve: 'equal-power',
        warpEnabled: sound.bpm > 0,
        sourceBpm: sound.bpm > 0 ? sound.bpm : undefined,
        stretchRatio: 1,
        pitchSemitones: 0,
        autoTuneEnabled: false,
        autoTuneStrength: 0.7,
      };
      commitState((prev) => ({ ...prev, clips: [...prev.clips, newClip] }));
      setSelectedClipId(newClip.id);
    },
    [commitState, currentTimeSec, selectedTrack],
  );

  const handleDropR2ClipOnTrack = useCallback(
    (r2ClipId: string, trackId: string, startSec: number) => {
      const sound = getR2SoundClipById(r2ClipId);
      if (sound) {
        handleAddR2SoundToTimeline(sound, trackId, startSec);
      }
    },
    [handleAddR2SoundToTimeline],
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
        fadeInSec: 0,
        fadeOutSec: 0,
        fadeCurve: 'equal-power',
        warpEnabled: false,
        stretchRatio: 1,
        pitchSemitones: 0,
        autoTuneEnabled: false,
        autoTuneStrength: 0.7,
      };
      commitState((prev) => ({ ...prev, clips: [...prev.clips, newClip] }));
      setSelectedClipId(newClip.id);
    },
    [commitState, currentTimeSec, selectedTrack],
  );

  // Mic Recording with Punch-In/Out & Armed Track Take Lanes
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

      const startAtSec = stateRef.current.punchInEnabled
        ? stateRef.current.punchInSec
        : currentTimeSec;
      const punchMaxDurSec = stateRef.current.punchInEnabled
        ? Math.max(1, stateRef.current.punchOutSec - stateRef.current.punchInSec)
        : null;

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
          const armedTrack = stateRef.current.tracks.find((t) => t.armed);
          const takeNum = (armedTrack?.takes.length ?? 0) + 1;
          const clipName = `Mic_Take_${takeNum}.wav`;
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

          const durSec = Math.max(0.5, Number(decoded.duration.toFixed(2)));
          const targetTrackId = armedTrack?.id ?? createId('trk');
          const newTake: TrackTake = {
            id: createId('take'),
            name: `Take ${takeNum}`,
            assetId,
            startSec: Number(startAtSec.toFixed(2)),
            durationSec: durSec,
            peaks,
            color: armedTrack?.color ?? TRACK_KIND_META.vocal.color,
          };

          const newClip: AudioClip = {
            id: createId('clip'),
            trackId: targetTrackId,
            name: clipName,
            assetId,
            startSec: Number(startAtSec.toFixed(2)),
            durationSec: durSec,
            trimOffsetSec: 0,
            sourceDurationSec: durSec,
            gainDb: 0,
            color: armedTrack?.color ?? TRACK_KIND_META.vocal.color,
            peaks,
            fadeInSec: 0.05,
            fadeOutSec: 0.05,
            fadeCurve: 'equal-power',
            warpEnabled: false,
            stretchRatio: 1,
            pitchSemitones: 0,
            autoTuneEnabled: false,
            autoTuneStrength: 0.7,
          };

          const libItem: LibraryAssetItem = {
            id: createId('lib'),
            name: clipName,
            assetId,
            category: 'Recorded',
            durationSec: durSec,
            bpm: stateRef.current.bpm,
            color: newClip.color,
            peaks,
            createdAt: Date.now(),
          };

          if (armedTrack) {
            commitState((prev) => ({
              ...prev,
              tracks: prev.tracks.map((t) =>
                t.id === armedTrack.id
                  ? { ...t, takesExpanded: true, takes: [...t.takes, newTake] }
                  : t,
              ),
              clips: [...prev.clips, newClip],
              library: [libItem, ...prev.library],
            }));
            setSelectedTrackId(armedTrack.id);
          } else {
            const newTrack: DawTrack = {
              id: targetTrackId,
              name: `Vocal Take ${stateRef.current.tracks.filter((t) => t.kind === 'vocal').length + 1}`,
              kind: 'vocal',
              color: TRACK_KIND_META.vocal.color,
              volumeDb: -2.0,
              pan: 0,
              muted: false,
              solo: false,
              armed: true,
              inputMonitor: false,
              inputSource: 'Mic 1',
              automationMode: 'read',
              spatialMode: 'bed',
              spatialPos: { x: 0, y: 0.85, z: 0 },
              insertSlots: ['eq', 'compressor', null, null, null],
              sendSlots: ['bus-reverb', null, null, null, null],
              sampleRate: decoded.sampleRate,
              bitDepth: '32-bit float',
              fx: createDefaultFx({ reverbMix: 0.14, compAmount: 0.3 }),
              eq: createDefaultProEq('vocal-clarity'),
              sends: { 'bus-reverb': 0.2, 'bus-delay': 0, 'bus-submix': 0 },
              outputBusId: 'master',
              takes: [newTake],
              compSections: [],
              takesExpanded: true,
              automationVisible: false,
              activeAutomationParam: 'volume',
              automation: {},
              spectrumVisible: false,
              spectralRegions: [],
            };
            commitState((prev) => ({
              ...prev,
              tracks: [...prev.tracks, newTrack],
              clips: [...prev.clips, newClip],
              library: [libItem, ...prev.library],
            }));
            setSelectedTrackId(newTrack.id);
          }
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
        const elapsed = (performance.now() - recordStartRef.current) / 1000;
        setRecordingSec(elapsed);
        if (punchMaxDurSec !== null && elapsed >= punchMaxDurSec) {
          stopMicRecording();
          return;
        }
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
      setRecordError(err instanceof Error ? err.message : 'Microphone access denied.');
    }
  }, [commitState, currentTimeSec, stopMicRecording]);

  // Custom AudioWorklet JS / IR (.wav) Loader
  const handleLoadPluginOrIr = useCallback(
    async (file: File) => {
      const ctx = engineRef.current?.ensureContext();
      if (!ctx) return;
      try {
        if (file.name.toLowerCase().endsWith('.wav')) {
          const loaded = await loadCustomImpulseResponseFile(file, ctx);
          setCustomIrs(listCustomIrs());
          if (selectedTrack) {
            updateTrack(
              selectedTrack.id,
              (t) => ({
                ...t,
                fx: { ...t.fx, reverbIr: 'custom', customIrId: loaded.id, reverbMix: Math.max(t.fx.reverbMix, 0.25) },
              }),
              false,
            );
          }
          setPluginStatus(`Loaded IR "${loaded.name}" (${loaded.durationSec}s)`);
        } else {
          const loaded = await loadSandboxedAudioWorkletFile(file, ctx);
          setCustomWorklets(listCustomWorklets());
          setPluginStatus(`Loaded AudioWorklet "${loaded.processorName}"`);
        }
      } catch (err) {
        setPluginStatus(err instanceof Error ? err.message : 'Failed to load file.');
      }
    },
    [selectedTrack, updateTrack],
  );

  // Project Persistence (New, Manual Save, Save .gleedwave-audio.json, Open .gleedwave-audio.json)
  const handleNewSession = useCallback(() => {
    engineRef.current?.stop();
    if (wasmActiveRef.current) {
      void soundcraftBridgeRef.current?.scNewSession('blank', 'Untitled Session');
    }
    setIsPlaying(false);
    setCurrentTimeSec(0);
    const fresh = createDefaultAudioProjectState();
    setProjectName('Untitled Session');
    setProjectData(fresh);
    void saveActiveSessionToIdb('Untitled Session', fresh);
    setUndoStack([]);
    setRedoStack([]);
    setSelectedTrackId(fresh.tracks[0]?.id ?? null);
    setSelectedClipId(fresh.clips[0]?.id ?? null);
    setActiveTab('tracks');
  }, [setProjectData, setProjectName]);

  const handleManualSave = useCallback(() => {
    const normalized = normalizeAudioProjectState(stateRef.current);
    setProjectData(normalized);
    void saveActiveSessionToIdb(projectNameRef.current, normalized);
    setSaveToast('Saved');
    window.setTimeout(() => setSaveToast(null), 1600);
  }, [setProjectData]);

  const handleSaveProjectBundle = useCallback(async () => {
    const res = await saveAudioProjectWithDriveFallback(
      projectNameRef.current,
      stateRef.current,
      true,
    );
    setSaveToast(res.syncedToDrive ? 'Synced to Drive' : 'Saved .json');
    window.setTimeout(() => setSaveToast(null), 2200);
  }, []);

  const handleOpenProjectBundle = useCallback(
    async (file: File) => {
      try {
        const text = await file.text();
        const { projectName: loadedName, state: loadedState } = parseAudioProjectBundle(text);
        engineRef.current?.stop();
        setIsPlaying(false);
        setProjectName(loadedName);
        setProjectData(loadedState);
        void saveActiveSessionToIdb(loadedName, loadedState);
        setSelectedTrackId(loadedState.tracks[0]?.id ?? null);
        setSelectedClipId(loadedState.clips[0]?.id ?? null);
        setSaveToast('Project loaded');
        window.setTimeout(() => setSaveToast(null), 2000);
      } catch {
        setSaveToast('Invalid project file');
        window.setTimeout(() => setSaveToast(null), 2000);
      }
    },
    [setProjectData, setProjectName],
  );

  // Active Pro EQ config (Track or Master)
  const activeEq: ProEqConfig =
    eqTargetMode === 'master' || !selectedTrack ? state.masterEq : selectedTrack.eq;

  const handleUpdateActiveEq = useCallback(
    (nextEq: ProEqConfig) => {
      if (eqTargetMode === 'master' || !selectedTrack) {
        if (wasmActiveRef.current) {
          soundcraftBridgeRef.current?.scApplyEqThrottled('master', 0, nextEq);
        }
        commitState((prev) => ({ ...prev, masterEq: nextEq }), false);
      } else {
        if (wasmActiveRef.current) {
          const trackIdx = stateRef.current.tracks.findIndex((t) => t.id === selectedTrack.id);
          soundcraftBridgeRef.current?.scApplyEqThrottled('track', Math.max(0, trackIdx), nextEq);
        }
        updateTrack(selectedTrack.id, (t) => ({ ...t, eq: nextEq }), false);
      }
    },
    [commitState, eqTargetMode, selectedTrack, updateTrack],
  );

  const handleAddMarker = useCallback(
    (customName?: string) => {
      commitState(
        (prev) => {
          const nextNum =
            prev.markers.reduce((m, item) => Math.max(m, item.number), 0) + 1;
          const colors = ['#eab308', '#22d3ee', '#a855f7', '#10b981', '#f97316'];
          const mk: TimelineMarker = {
            id: createId('mk'),
            number: nextNum,
            name: customName || `Marker ${nextNum}`,
            timeSec: Number(currentTimeSec.toFixed(2)),
            color: colors[(nextNum - 1) % colors.length],
          };
          return { ...prev, markers: [...prev.markers, mk] };
        },
        true,
        customName ? `Add Marker "${customName}"` : 'Add Marker',
      );
    },
    [commitState, currentTimeSec],
  );

  const handleDeleteMarker = useCallback(
    (markerId: string) => {
      commitState(
        (prev) => ({ ...prev, markers: prev.markers.filter((m) => m.id !== markerId) }),
        true,
        'Delete Marker',
      );
    },
    [commitState],
  );

  const handleAddMidiNote = useCallback(
    (note: MidiNote) => {
      commitState(
        (prev) => ({ ...prev, midiNotes: [...prev.midiNotes, note] }),
        true,
        'Add MIDI Note',
      );
    },
    [commitState],
  );

  const handleUpdateMidiNote = useCallback(
    (noteId: string, patch: Partial<MidiNote>) => {
      commitState(
        (prev) => ({
          ...prev,
          midiNotes: prev.midiNotes.map((n) => (n.id === noteId ? { ...n, ...patch } : n)),
        }),
        false,
      );
    },
    [commitState],
  );

  const handleDeleteMidiNote = useCallback(
    (noteId: string) => {
      commitState(
        (prev) => ({ ...prev, midiNotes: prev.midiNotes.filter((n) => n.id !== noteId) }),
        true,
        'Delete MIDI Note',
      );
    },
    [commitState],
  );

  const handleDropProjectClipOnTrack = useCallback(
    (clipId: string, targetTrackId: string, startSec: number) => {
      const source = stateRef.current.clips.find((c) => c.id === clipId);
      const targetTrack = stateRef.current.tracks.find((t) => t.id === targetTrackId);
      if (!source || !targetTrack) return;
      const copy: AudioClip = {
        ...source,
        id: createId('clip'),
        trackId: targetTrackId,
        color: targetTrack.color,
        startSec,
      };
      commitState(
        (prev) => ({ ...prev, clips: [...prev.clips, copy] }),
        true,
        `Place ${source.name}`,
      );
      setSelectedClipId(copy.id);
      setSelectedTrackId(targetTrackId);
    },
    [commitState],
  );

  const handleSetTrackInsertSlot = useCallback(
    (trackId: string, slotIndex: number, pluginId: MixerInsertPluginId | null) => {
      commitState(
        (prev) => ({
          ...prev,
          tracks: prev.tracks.map((t) => {
            if (t.id !== trackId) return t;
            const slots = [...t.insertSlots];
            while (slots.length < 6) slots.push(null);
            slots[slotIndex] = pluginId;
            const bypassed = [...(t.insertBypassed ?? [false, false, false, false, false, false])];
            while (bypassed.length < 6) bypassed.push(false);
            bypassed[slotIndex] = false;
            const nextFx = { ...t.fx };
            const nextEq = { ...t.eq };
            if (pluginId === 'eq') nextEq.enabled = true;
            if (pluginId === 'compressor' && nextFx.compAmount < 0.1) nextFx.compAmount = 0.35;
            if (pluginId === 'rnnoise') {
              nextFx.enhanceVoiceEnabled = true;
              nextFx.enhanceVoiceBypass = false;
            }
            if (pluginId === 'saturation') nextFx.saturationEnabled = true;
            if (pluginId === 'chorus' && nextFx.chorusMix < 0.05) nextFx.chorusMix = 0.25;
            if (pluginId === 'convolutionReverb' && nextFx.reverbMix < 0.05) nextFx.reverbMix = 0.25;
            if (pluginId === 'delay' && nextFx.delayMix < 0.05) nextFx.delayMix = 0.2;
            if (pluginId === 'limiter') nextFx.limiterEnabled = true;
            if (pluginId === 'deEsser') nextFx.deEsserEnabled = true;
            if (pluginId === 'noiseGate') nextFx.noiseGateEnabled = true;
            return { ...t, insertSlots: slots, insertBypassed: bypassed, fx: nextFx, eq: nextEq };
          }),
        }),
        true,
        pluginId ? `Insert ${pluginId}` : 'Clear Insert Slot',
      );
      if (pluginId === 'rnnoise' && !isRnnoiseWasmLoaded()) {
        setEnhanceVoiceStatus('loading');
        void loadRnnoiseWasmModule().then((mod) => {
          setEnhanceVoiceStatus(mod ? 'ready' : 'fallback');
        });
      }
    },
    [commitState],
  );

  const handleToggleTrackInsertBypass = useCallback(
    (trackId: string, slotIndex: number) => {
      commitState(
        (prev) => ({
          ...prev,
          tracks: prev.tracks.map((t) => {
            if (t.id !== trackId) return t;
            const bypassed = [...(t.insertBypassed ?? [false, false, false, false, false, false])];
            while (bypassed.length < 6) bypassed.push(false);
            const nextBypassed = !bypassed[slotIndex];
            bypassed[slotIndex] = nextBypassed;
            const pluginId = t.insertSlots[slotIndex];
            const nextFx = { ...t.fx };
            const nextEq = { ...t.eq };
            if (pluginId === 'eq') nextEq.enabled = !nextBypassed;
            if (pluginId === 'rnnoise') nextFx.enhanceVoiceBypass = nextBypassed;
            if (pluginId === 'saturation') nextFx.saturationEnabled = !nextBypassed;
            if (pluginId === 'limiter') nextFx.limiterEnabled = !nextBypassed;
            if (pluginId === 'deEsser') nextFx.deEsserEnabled = !nextBypassed;
            if (pluginId === 'noiseGate') nextFx.noiseGateEnabled = !nextBypassed;
            return { ...t, insertBypassed: bypassed, fx: nextFx, eq: nextEq };
          }),
        }),
        false,
      );
    },
    [commitState],
  );

  const handleMoveTrackInsertSlot = useCallback(
    (trackId: string, slotIndex: number, dir: -1 | 1) => {
      commitState(
        (prev) => ({
          ...prev,
          tracks: prev.tracks.map((t) => {
            if (t.id !== trackId) return t;
            const targetIdx = slotIndex + dir;
            if (targetIdx < 0 || targetIdx >= 6) return t;
            const slots = [...t.insertSlots];
            while (slots.length < 6) slots.push(null);
            const bypassed = [...(t.insertBypassed ?? [false, false, false, false, false, false])];
            while (bypassed.length < 6) bypassed.push(false);
            [slots[slotIndex], slots[targetIdx]] = [slots[targetIdx], slots[slotIndex]];
            [bypassed[slotIndex], bypassed[targetIdx]] = [bypassed[targetIdx], bypassed[slotIndex]];
            return { ...t, insertSlots: slots, insertBypassed: bypassed };
          }),
        }),
        true,
        'Reorder Insert Slot',
      );
    },
    [commitState],
  );

  const saveLabel =
    saveToast ?? (saveStatus === 'saving' ? 'Saving…' : scDirty && engineMode === 'wasm' ? 'Save*' : 'Save');

  const handleToggleEnhanceVoice = useCallback(
    (enabled: boolean) => {
      if (!selectedTrack) return;
      updateTrack(
        selectedTrack.id,
        (t) => ({
          ...t,
          fx: {
            ...t.fx,
            enhanceVoiceEnabled: enabled,
            enhanceVoiceBypass: enabled ? false : t.fx.enhanceVoiceBypass,
          },
        }),
        true,
      );
      if (enabled && !isRnnoiseWasmLoaded()) {
        setEnhanceVoiceStatus('loading');
        void loadRnnoiseWasmModule().then((mod) => {
          setEnhanceVoiceStatus(mod ? 'ready' : 'fallback');
        });
      } else if (enabled) {
        setEnhanceVoiceStatus('ready');
      }
    },
    [selectedTrack, updateTrack],
  );

  return (
    <div
      id="audio-studio-root"
      className={`audio-studio-shell ${effectiveTheme} mode-${viewMode}`}
      data-theme={effectiveTheme}
      onDragOver={(e) => {
        if (e.dataTransfer?.types?.includes('Files')) {
          e.preventDefault();
          e.dataTransfer.dropEffect = 'copy';
          if (!isDragOver) setIsDragOver(true);
        }
      }}
      onDragLeave={(e) => {
        if (e.currentTarget === e.target) {
          setIsDragOver(false);
        }
      }}
      onDrop={(e) => {
        if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
          e.preventDefault();
          setIsDragOver(false);
          void handleImportFiles(e.dataTransfer.files);
        }
      }}
    >
      {/* Top Bar */}
      <AudioTopBar
        sessionTitle={projectName}
        onChangeSessionTitle={setProjectName}
        isDirty={scDirty}
        onBackToStudioHome={() => navigate('/')}
        onNewSession={handleNewSession}
        onSaveProjectBundle={() => void handleSaveProjectBundle()}
        onOpenProjectBundle={(file) => void handleOpenProjectBundle(file)}
        onImportAudioFiles={(files) => void handleImportFiles(files)}
        onOpenSoundCraftSession={handleOpenSoundCraftSession}
        onSaveSoundCraftSession={() => void handleSaveSoundCraftSession()}
        onExportWavQuick={(opts) => void handleExportWavQuick(opts)}
        exportProgressLabel={exportProgressLabel}
        viewMode={viewMode}
        wasmStatus={wasmStatus}
        wasmLoadLabel={wasmLoadLabel}
        onChangeViewMode={handleChangeViewMode}
        visualizerDockOpen={visualizerDockOpen}
        onToggleVisualizerDock={() => setVisualizerDockOpen((v) => !v)}
        canUndo={undoStack.length > 0}
        canRedo={redoStack.length > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onSave={handleManualSave}
        saveLabel={saveLabel}
        onOpenExport={() => setExportOpen(true)}
        detailsOpen={detailsOpen}
        onToggleDetails={() => setDetailsOpen((v) => !v)}
        showDetailsToggle={!isHybridLayout && !showNativeSoundCraftCanvas}
        theme={effectiveTheme}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
      />

      {/* Non-blocking IndexedDB Restore Prompt */}
      {pendingRestoreSession && (
        <div id="audio-restore-banner" className="audio-restore-banner" role="status">
          <span>
            Autosaved session available: <strong>{pendingRestoreSession.projectName}</strong> (
            {pendingRestoreSession.state.tracks.length} tracks)
          </span>
          <div className="audio-restore-banner-actions">
            <button
              id="audio-restore-session-btn"
              type="button"
              className="audio-restore-btn"
              onClick={handleRestoreSavedSession}
            >
              Restore last session
            </button>
            <button
              id="audio-dismiss-session-btn"
              type="button"
              className="audio-dismiss-btn"
              onClick={handleDismissSavedSession}
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Main Workspace: Hybrid | Native | Fast React UI */}
      {isHybridLayout ? (
        <div id="audio-hybrid-workspace" className="audio-workspace-body audio-hybrid-workspace">
          <AudioIconRail
            activeTab={activeTab}
            trackCount={state.tracks.length}
            isRecording={isRecording}
            onSelectTab={setActiveTab}
            hybridMode
            activeHybridDrawer={hybridDrawer}
            onSelectHybridDrawer={(tab) =>
              setHybridDrawer((prev) => (prev === tab ? null : tab))
            }
          />

          {hybridDrawer === 'library' && (
            <LibraryDrawer
              library={state.library}
              auditioningId={auditioningId}
              onImportFiles={(files) => void handleImportFiles(files)}
              onAuditionAsset={(assetId) => void handleAuditionAsset(assetId)}
              onAddR2SoundToTimeline={(sound) => handleAddR2SoundToTimeline(sound)}
              onAddLibraryItemToTimeline={handleAddLibraryItemToTimeline}
              onClose={() => setHybridDrawer(null)}
            />
          )}

          {hybridDrawer === 'eq' && (
            <aside
              id="audio-hybrid-drawer-eq"
              className="audio-side-drawer audio-hybrid-drawer"
              aria-label="Pro EQ Drawer"
            >
              <div className="audio-drawer-head">
                <span className="audio-drawer-title">
                  <Sliders size={14} />
                  <span>Pro EQ</span>
                </span>
                <button
                  type="button"
                  className="audio-mini-close-btn"
                  onClick={() => setHybridDrawer(null)}
                  aria-label="Close Pro EQ drawer"
                >
                  <X size={14} />
                </button>
              </div>
              <div className="audio-drawer-body audio-hybrid-drawer-embed">
                <ProEqEditor
                  eq={activeEq}
                  targetLabel={selectedTrack?.name ?? 'Track'}
                  targetMode={eqTargetMode}
                  onChangeTargetMode={setEqTargetMode}
                  onChangeEq={handleUpdateActiveEq}
                  onClose={() => setHybridDrawer(null)}
                  engine={engineRef.current}
                  analyserTarget={
                    eqTargetMode === 'master' || !selectedTrack ? 'master' : selectedTrack.id
                  }
                  theme={theme}
                />
              </div>
            </aside>
          )}

          {hybridDrawer === 'spatial' && (
            <aside
              id="audio-hybrid-drawer-spatial"
              className="audio-side-drawer audio-hybrid-drawer"
              aria-label="Spatial 7.1.4 Drawer"
            >
              <div className="audio-drawer-body audio-hybrid-drawer-embed">
                <SpatialRendererPanel
                  open
                  tracks={state.tracks}
                  selectedTrackId={selectedTrack?.id ?? null}
                  onSelectTrack={(id) => setSelectedTrackId(id)}
                  onUpdateSpatialPos={(id, spatialPos: SpatialPosition) =>
                    updateTrack(id, (t) => ({ ...t, spatialPos, pan: spatialPos.x }), false)
                  }
                  onClose={() => setHybridDrawer(null)}
                />
              </div>
            </aside>
          )}

          {hybridDrawer === 'session' && (
            <aside
              id="audio-hybrid-drawer-session"
              className="audio-side-drawer audio-hybrid-drawer"
              aria-label="Session Info & Export Drawer"
            >
              <div className="audio-drawer-head">
                <span className="audio-drawer-title">
                  <Download size={14} />
                  <span>Session &amp; Export</span>
                </span>
                <button
                  type="button"
                  className="audio-mini-close-btn"
                  onClick={() => setHybridDrawer(null)}
                  aria-label="Close Session drawer"
                >
                  <X size={14} />
                </button>
              </div>
              <div className="audio-drawer-body">
                <div className="audio-hybrid-session-card">
                  <div className="audio-hybrid-session-row">
                    <span>Session</span>
                    <strong>{projectName || 'Untitled Session'}</strong>
                  </div>
                  <div className="audio-hybrid-session-row">
                    <span>Engine</span>
                    <strong className="mono">SoundCraft WASM</strong>
                  </div>
                  <div className="audio-hybrid-session-row">
                    <span>Tempo / Key</span>
                    <strong className="mono">
                      {state.bpm} BPM · {state.musicalKey}
                    </strong>
                  </div>
                  <div className="audio-hybrid-session-row">
                    <span>Format</span>
                    <strong className="mono">48 kHz · 24-bit</strong>
                  </div>
                  <div className="audio-hybrid-session-row">
                    <span>State</span>
                    <strong>{scDirty ? 'Unsaved edits' : 'Synced'}</strong>
                  </div>
                </div>

                <div className="audio-hybrid-action-list">
                  <button
                    type="button"
                    className="audio-hybrid-action-btn"
                    onClick={handleOpenSoundCraftSession}
                  >
                    <FolderOpen size={14} />
                    <span>Open SoundCraft (.scraftz)</span>
                  </button>
                  <button
                    type="button"
                    className="audio-hybrid-action-btn"
                    onClick={() => void handleSaveSoundCraftSession()}
                  >
                    <CloudUpload size={14} />
                    <span>Save Project (.scraftz)</span>
                  </button>
                  <button
                    type="button"
                    className="audio-hybrid-action-btn"
                    onClick={() => void handleExportWavQuick({ bitDepth: 24, sampleRate: 48000 })}
                  >
                    <Download size={14} />
                    <span>Export 24-bit / 48 kHz WAV</span>
                  </button>
                  <button
                    type="button"
                    className="audio-hybrid-action-btn"
                    onClick={() => void handleExportWavQuick({ bitDepth: 16, sampleRate: 44100 })}
                  >
                    <Download size={14} />
                    <span>Export 16-bit / 44.1 kHz WAV</span>
                  </button>
                  <button
                    type="button"
                    className="audio-hybrid-action-btn"
                    onClick={() => setExportOpen(true)}
                  >
                    <Sliders size={14} />
                    <span>Advanced Export (MP3 / FLAC)…</span>
                  </button>
                  <button
                    type="button"
                    className="audio-hybrid-action-btn"
                    onClick={handleManualSave}
                  >
                    <Save size={14} />
                    <span>Save Offline Backup</span>
                  </button>
                </div>
              </div>
            </aside>
          )}

          <div className="audio-hybrid-center">
            <HybridDawStage
              tracks={state.tracks}
              clips={state.clips}
              markers={state.markers}
              selectedTrackId={selectedTrack?.id ?? null}
              selectedClipId={selectedClipId}
              currentTimeSec={currentTimeSec}
              totalDurationSec={totalDurationSec}
              zoomPxPerSec={state.zoomPxPerSec}
              bpm={state.bpm}
              meter={state.meter}
              musicalKey={state.musicalKey}
              editMode={state.editMode}
              isPlaying={isPlaying || scPlaying}
              isRecording={isRecording}
              loopEnabled={state.loopEnabled}
              trackLevels={trackLevels}
              onSelectTrack={(id) => setSelectedTrackId(id)}
              onSelectClip={(clipId, trackId) => {
                setSelectedClipId(clipId);
                setSelectedTrackId(trackId);
              }}
              onScrub={handleScrub}
              onTogglePlay={() => void handleTogglePlay()}
              onPause={() => {
                if (wasmActiveRef.current) {
                  void soundcraftBridgeRef.current?.scPause();
                }
                engineRef.current?.stop();
                setIsPlaying(false);
              }}
              onSkipStart={() => {
                if (wasmActiveRef.current) {
                  void soundcraftBridgeRef.current?.scReturnToZero();
                }
                handleScrub(0);
              }}
              onToggleRecord={() => {
                if (wasmActiveRef.current) {
                  void soundcraftBridgeRef.current?.scRecord();
                }
                if (isRecording) stopMicRecording();
                else void startMicRecording();
              }}
              onToggleLoop={() => {
                const nextLoop = !stateRef.current.loopEnabled;
                if (wasmActiveRef.current) {
                  void soundcraftBridgeRef.current?.scSetLoop(nextLoop);
                }
                commitState((prev) => ({ ...prev, loopEnabled: nextLoop }), false);
              }}
              onChangeEditMode={(editMode: EditMode) =>
                commitState(
                  (prev) => ({
                    ...prev,
                    editMode,
                    snapEnabled: editMode === 'grid',
                  }),
                  false,
                )
              }
              onChangeBpm={(bpm) => {
                if (wasmActiveRef.current) {
                  void soundcraftBridgeRef.current?.scSetTempo(bpm);
                }
                commitState((prev) => ({ ...prev, bpm }), false);
              }}
              onChangeMeter={(meter) => commitState((prev) => ({ ...prev, meter }), false)}
              onChangeKey={(musicalKey: MusicalKey) =>
                commitState((prev) => ({ ...prev, musicalKey }), false)
              }
              onToggleMute={(id) => updateTrack(id, (t) => ({ ...t, muted: !t.muted }))}
              onToggleSolo={(id) => updateTrack(id, (t) => ({ ...t, solo: !t.solo }))}
              onToggleArm={handleToggleTrackArm}
              onChangeTrackVolume={(id, volumeDb) =>
                updateTrack(id, (t) => ({ ...t, volumeDb }), false)
              }
              onChangeTrackPan={(id, pan) => updateTrack(id, (t) => ({ ...t, pan }), false)}
              onMoveClip={handleMoveClip}
              onJumpToMarker={(mk) => handleScrub(mk.timeSec)}
              onOpenTrackEqDrawer={(trackId) => {
                setSelectedTrackId(trackId);
                setEqTargetMode('track');
                setHybridDrawer('eq');
              }}
            />

            {visualizerDockOpen && (
              <div
                id="audio-hybrid-visualizer-dock"
                className="audio-hybrid-visualizer-dock"
                style={{ height: `${visualizerDockHeight}px`, minHeight: `${visualizerDockHeight}px` }}
                aria-label="Aurora Scope Audio Visualizer Dock"
              >
                <div
                  className="audio-visualizer-resize-handle"
                  role="separator"
                  aria-orientation="horizontal"
                  aria-label="Resize Aurora Scope dock"
                  onPointerDown={handleVisualizerResizeStart}
                  title="Drag to resize Aurora Scope"
                />
                <AudioVisualizer
                  variant="aurora-dock"
                  isPlaying={isPlaying || scPlaying}
                  preferSoundCraft
                  getFallbackAnalyser={() => engineRef.current?.getMasterAnalyserNode() ?? null}
                  presetId={visualizerPreset}
                  onChangePreset={setVisualizerPreset}
                />
              </div>
            )}
          </div>
        </div>
      ) : showNativeSoundCraftCanvas ? (
        <div
          id="soundcraft-ui-stage"
          ref={soundcraftStageRef}
          className="soundcraft-ui-stage"
          aria-label="SoundCraft Native DAW Canvas"
        />
      ) : (
        <>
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

        {activeTab === 'library' && (
          <LibraryDrawer
            library={state.library}
            auditioningId={auditioningId}
            onImportFiles={(files) => void handleImportFiles(files)}
            onAuditionAsset={(assetId) => void handleAuditionAsset(assetId)}
            onAddR2SoundToTimeline={(sound) => handleAddR2SoundToTimeline(sound)}
            onAddLibraryItemToTimeline={handleAddLibraryItemToTimeline}
            onClose={() => setActiveTab('tracks')}
          />
        )}

        {activeTab === 'record' && (
          <RecordDrawer
            tracks={state.tracks}
            isRecording={isRecording}
            recordingSec={recordingSec}
            micLevel={micLevel}
            recordError={recordError}
            punchInEnabled={state.punchInEnabled}
            punchInSec={state.punchInSec}
            punchOutSec={state.punchOutSec}
            onToggleTrackArm={handleToggleTrackArm}
            onChangePunch={(patch) => commitState((prev) => ({ ...prev, ...patch }), false)}
            onStartRecord={() => void startMicRecording()}
            onStopRecord={stopMicRecording}
            onAddTakeToArmedTrack={() => {
              const target = state.tracks.find((t) => t.armed) ?? state.tracks[0];
              if (target) {
                handleAddTakeToTrack(target.id);
                setActiveTab('tracks');
              }
            }}
            onClose={() => setActiveTab('tracks')}
          />
        )}

        {activeTab === 'effects' && (
          <EffectsDrawer
            track={selectedTrack}
            allTracks={state.tracks}
            customIrs={customIrs}
            customWorklets={customWorklets}
            pluginStatus={pluginStatus}
            onChangeFx={(patch) => {
              if (!selectedTrack) return;
              updateTrack(selectedTrack.id, (t) => ({ ...t, fx: { ...t.fx, ...patch } }), false);
            }}
            onMoveInsert={(insertId: FxInsertId, dir: -1 | 1) => {
              if (!selectedTrack) return;
              updateTrack(selectedTrack.id, (t) => {
                const order = [...t.fx.insertOrder];
                const idx = order.indexOf(insertId);
                const nextIdx = idx + dir;
                if (idx < 0 || nextIdx < 0 || nextIdx >= order.length) return t;
                const [item] = order.splice(idx, 1);
                order.splice(nextIdx, 0, item);
                return { ...t, fx: { ...t.fx, insertOrder: order } };
              });
            }}
            onLoadPluginOrIr={(file) => void handleLoadPluginOrIr(file)}
            onResetFx={() => {
              if (!selectedTrack) return;
              updateTrack(selectedTrack.id, (t) => ({ ...t, fx: createDefaultFx() }));
            }}
            onClose={() => setActiveTab('tracks')}
          />
        )}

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
            <ProMixerView
              sessionTitle={projectName}
              tracks={state.tracks}
              buses={state.buses}
              selectedTrackId={selectedTrack?.id ?? null}
              focusRequestSeq={mixerFocusSeq}
              trackLevels={trackLevels}
              trackStereoLevels={trackStereoLevels}
              masterVolumeDb={state.masterVolumeDb}
              masterLevel={masterLevel}
              masterStereoLevel={masterStereoLevel}
              masterLoudness={masterLoudness}
              onSelectTrack={(id, openDetails) => {
                setSelectedTrackId(id);
                if (openDetails) setDetailsOpen(true);
              }}
              onToggleMute={(id) => updateTrack(id, (t) => ({ ...t, muted: !t.muted }))}
              onToggleSolo={(id) => updateTrack(id, (t) => ({ ...t, solo: !t.solo }))}
              onTogglePfl={(id) => updateTrack(id, (t) => ({ ...t, pfl: !t.pfl }), false)}
              onTogglePhaseInvert={(id) =>
                updateTrack(id, (t) => ({ ...t, phaseInvert: !t.phaseInvert }), false)
              }
              onToggleTrackVisibility={(id) =>
                updateTrack(id, (t) => ({ ...t, hiddenInMixer: !t.hiddenInMixer }), false)
              }
              onChangeTrackVolume={(id, volumeDb) =>
                updateTrack(id, (t) => ({ ...t, volumeDb }), false)
              }
              onChangeTrackPan={(id, pan) => updateTrack(id, (t) => ({ ...t, pan }), false)}
              onUpdateTrackSpatialPos={(id, spatialPos: SpatialPosition) =>
                updateTrack(id, (t) => ({ ...t, spatialPos, pan: spatialPos.x }), false)
              }
              onChangeTrackIo={(id, patch) =>
                updateTrack(id, (t) => ({ ...t, ...patch }), false)
              }
              onSetTrackInsertSlot={handleSetTrackInsertSlot}
              onToggleTrackInsertBypass={handleToggleTrackInsertBypass}
              onMoveTrackInsertSlot={handleMoveTrackInsertSlot}
              onChangeTrackSendLevel={(id, busId, level) =>
                updateTrack(
                  id,
                  (t) => ({ ...t, sends: { ...t.sends, [busId]: level } }),
                  false,
                )
              }
              onChangeTrackFx={(id, patch) =>
                updateTrack(id, (t) => ({ ...t, fx: { ...t.fx, ...patch } }), false)
              }
              onOpenTrackEq={(trackId) => {
                setSelectedTrackId(trackId);
                setEqTargetMode('track');
                setActiveTab('eq');
              }}
              onOpenMasterEq={() => {
                setEqTargetMode('master');
                setActiveTab('eq');
              }}
              onOpenTrackDetails={(trackId) => {
                setSelectedTrackId(trackId);
                setDetailsOpen(true);
              }}
              onChangeMasterVolume={(db) => {
                if (wasmActiveRef.current) {
                  soundcraftBridgeRef.current?.scSetMasterVolumeThrottled(db);
                }
                commitState((prev) => ({ ...prev, masterVolumeDb: db }), false);
              }}
              onClose={() => setActiveTab('tracks')}
            />
          ) : (
            <div className="audio-edit-shell">
              <div className="audio-edit-top">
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
                  meter={state.meter}
                  editMode={state.editMode}
                  gridResolution={state.gridResolution}
                  markers={state.markers}
                  clipsPanelOpen={clipsPanelOpen}
                  bottomDockOpen={bottomDockOpen}
                  punchInEnabled={state.punchInEnabled}
                  punchInSec={state.punchInSec}
                  punchOutSec={state.punchOutSec}
                  trackLevels={trackLevels}
                  isRecording={isRecording}
                  onSelectTrack={(id) => {
                    setSelectedTrackId(id);
                  }}
                  onSelectClip={(clipId, trackId) => {
                    setSelectedClipId(clipId);
                    setSelectedTrackId(trackId);
                  }}
                  onScrub={handleScrub}
                  onChangeEditMode={(editMode: EditMode) =>
                    commitState(
                      (prev) => ({
                        ...prev,
                        editMode,
                        snapEnabled: editMode === 'grid',
                      }),
                      false,
                    )
                  }
                  onChangeGridResolution={(gridResolution: GridResolution) =>
                    commitState((prev) => ({ ...prev, gridResolution }), false)
                  }
                  onChangeBpm={(bpm) => {
                    if (wasmActiveRef.current) {
                      void soundcraftBridgeRef.current?.scSetTempo(bpm);
                    }
                    commitState((prev) => ({ ...prev, bpm }), false);
                  }}
                  onChangeMeter={(meter) => commitState((prev) => ({ ...prev, meter }), false)}
                  onJumpToMarker={(mk) => handleScrub(mk.timeSec)}
                  onAddMarkerAtPlayhead={() => handleAddMarker()}
                  onToggleClipsPanel={() => setClipsPanelOpen((v) => !v)}
                  onToggleBottomDock={() => setBottomDockOpen((v) => !v)}
                  onToggleRecordArm={() => setActiveTab('record')}
                  onToggleTrackArm={handleToggleTrackArm}
                  onTogglePunchIn={() =>
                    commitState((prev) => ({ ...prev, punchInEnabled: !prev.punchInEnabled }), false)
                  }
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
                  onUpdateClipFades={handleUpdateClipFades}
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
                  onToggleAutomationLane={(trackId) =>
                    updateTrack(
                      trackId,
                      (t) => ({ ...t, automationVisible: !t.automationVisible }),
                      false,
                    )
                  }
                  onChangeAutomationParam={(trackId, param: AutomationParam) =>
                    updateTrack(trackId, (t) => ({ ...t, activeAutomationParam: param }), false)
                  }
                  onUpdateAutomationPoints={(
                    trackId,
                    param: AutomationParam,
                    points: AutomationPoint[],
                  ) =>
                    updateTrack(
                      trackId,
                      (t) => ({ ...t, automation: { ...t.automation, [param]: points } }),
                      false,
                    )
                  }
                  onToggleSpectrumLane={(trackId) =>
                    updateTrack(
                      trackId,
                      (t) => ({ ...t, spectrumVisible: !t.spectrumVisible }),
                      false,
                    )
                  }
                  onAddSpectralRegion={(trackId, region: SpectralHealRegion) =>
                    updateTrack(
                      trackId,
                      (t) => ({ ...t, spectralRegions: [...t.spectralRegions, region] }),
                      true,
                    )
                  }
                  onDeleteSpectralRegion={(trackId, regionId: string) =>
                    updateTrack(
                      trackId,
                      (t) => ({
                        ...t,
                        spectralRegions: t.spectralRegions.filter((r) => r.id !== regionId),
                      }),
                      true,
                    )
                  }
                  onClearSpectralRegions={(trackId) =>
                    updateTrack(trackId, (t) => ({ ...t, spectralRegions: [] }), true)
                  }
                  onToggleTakesExpanded={(trackId) =>
                    updateTrack(trackId, (t) => ({ ...t, takesExpanded: !t.takesExpanded }), false)
                  }
                  onSelectTakeCompRange={handleSelectTakeCompRange}
                  onAddTakeToTrack={handleAddTakeToTrack}
                  onBuildCompToTrack={handleBuildCompToTrack}
                  onDropR2ClipOnTrack={handleDropR2ClipOnTrack}
                  onDropProjectClipOnTrack={handleDropProjectClipOnTrack}
                />

                <ClipsPanel
                  open={clipsPanelOpen}
                  clips={state.clips}
                  tracks={state.tracks}
                  selectedClipId={selectedClipId}
                  onSelectAndJump={(clip) => {
                    setSelectedClipId(clip.id);
                    setSelectedTrackId(clip.trackId);
                    handleScrub(clip.startSec);
                  }}
                  onPlaceClipOnSelectedTrack={(clip) => {
                    const targetId = selectedTrack?.id ?? clip.trackId;
                    handleDropProjectClipOnTrack(clip.id, targetId, Number(currentTimeSec.toFixed(2)));
                  }}
                  onClose={() => setClipsPanelOpen(false)}
                />
              </div>

              <EditBottomDock
                open={bottomDockOpen}
                activeTab={bottomDockTab}
                heightPx={bottomDockHeight}
                selectedTrack={selectedTrack}
                bpm={state.bpm}
                meter={state.meter}
                gridResolution={state.gridResolution}
                currentTimeSec={currentTimeSec}
                midiNotes={state.midiNotes}
                markers={state.markers}
                undoHistory={undoStack.map((u) => ({
                  id: u.id,
                  label: u.label,
                  timestamp: u.timestamp,
                }))}
                onChangeTab={setBottomDockTab}
                onChangeHeight={setBottomDockHeight}
                onToggleOpen={() => setBottomDockOpen((v) => !v)}
                onAddMidiNote={handleAddMidiNote}
                onUpdateMidiNote={handleUpdateMidiNote}
                onDeleteMidiNote={handleDeleteMidiNote}
                onPreviewMidiNote={(pitch, vel) =>
                  engineRef.current?.playMidiPreviewNote(pitch, vel)
                }
                onScrub={handleScrub}
                onJumpToMarker={(mk) => handleScrub(mk.timeSec)}
                onAddMarker={handleAddMarker}
                onDeleteMarker={handleDeleteMarker}
                onRollbackToHistoryIndex={handleRollbackToHistoryIndex}
              />
            </div>
          )}
        </main>

        {/* Right Panel: Track & Clip Details */}
        {activeTab !== 'eq' && (
          <TrackDetailsPanel
            track={selectedTrack}
            allTracks={state.tracks}
            selectedClip={selectedClip}
            trackClips={selectedTrackClips}
            buses={state.buses}
            musicalKey={state.musicalKey}
            currentTimeSec={currentTimeSec}
            open={detailsOpen}
            enhanceVoiceStatus={enhanceVoiceStatus}
            trackStereoLevel={
              selectedTrack
                ? (trackStereoLevels[selectedTrack.id] ?? {
                    l: trackLevels[selectedTrack.id] ?? 0,
                    r: (trackLevels[selectedTrack.id] ?? 0) * 0.95,
                  })
                : undefined
            }
            mixerOpen={activeTab === 'mixer'}
            onClose={() => setDetailsOpen(false)}
            onChangeVolume={(volumeDb) => {
              if (!selectedTrack) return;
              updateTrack(selectedTrack.id, (t) => ({ ...t, volumeDb }), false);
            }}
            onChangePan={(pan) => {
              if (!selectedTrack) return;
              updateTrack(selectedTrack.id, (t) => ({ ...t, pan }), false);
            }}
            onToggleMute={() => {
              if (!selectedTrack) return;
              updateTrack(selectedTrack.id, (t) => ({ ...t, muted: !t.muted }));
            }}
            onToggleSolo={() => {
              if (!selectedTrack) return;
              updateTrack(selectedTrack.id, (t) => ({ ...t, solo: !t.solo }));
            }}
            onTogglePfl={() => {
              if (!selectedTrack) return;
              updateTrack(selectedTrack.id, (t) => ({ ...t, pfl: !t.pfl }), false);
            }}
            onChangeFx={(patch) => {
              if (!selectedTrack) return;
              updateTrack(selectedTrack.id, (t) => ({ ...t, fx: { ...t.fx, ...patch } }), false);
            }}
            onToggleEnhanceVoice={handleToggleEnhanceVoice}
            onChangeSend={(busId, level) => {
              if (!selectedTrack) return;
              updateTrack(
                selectedTrack.id,
                (t) => ({ ...t, sends: { ...t.sends, [busId]: level } }),
                false,
              );
            }}
            onChangeOutputBus={(busId) => {
              if (!selectedTrack) return;
              updateTrack(selectedTrack.id, (t) => ({ ...t, outputBusId: busId }), false);
            }}
            onUpdateClip={handleUpdateClip}
            onOpenProEq={() => {
              setEqTargetMode('track');
              setActiveTab('eq');
            }}
            onOpenEffectsDrawer={() => setActiveTab('effects')}
            onOpenMixer={(trackId) => {
              setSelectedTrackId(trackId);
              setActiveTab('mixer');
              setMixerFocusSeq((seq) => seq + 1);
            }}
          />
        )}
      </div>

          {/* Expanded Resizable AURORA SCOPE Dock */}
          <div
            id="audio-react-visualizer-dock"
            className="audio-hybrid-visualizer-dock audio-react-visualizer-dock"
            style={{ height: `${visualizerDockHeight}px`, minHeight: `${visualizerDockHeight}px` }}
            aria-label="Aurora Scope Audio Visualizer Dock"
          >
            <div
              className="audio-visualizer-resize-handle"
              role="separator"
              aria-orientation="horizontal"
              aria-label="Resize Aurora Scope dock"
              onPointerDown={handleVisualizerResizeStart}
              title="Drag to resize Aurora Scope"
            />
            <AudioVisualizer
              variant="aurora-dock"
              isPlaying={isPlaying}
              preferSoundCraft={engineMode === 'wasm' && wasmStatus === 'ready'}
              getFallbackAnalyser={() => engineRef.current?.getMasterAnalyserNode() ?? null}
              presetId={visualizerPreset}
              onChangePreset={setVisualizerPreset}
            />
          </div>
        </>
      )}

      {/* Drag-and-drop overlay */}
      {isDragOver && (
        <div id="audio-drop-overlay" className="audio-drop-overlay" aria-hidden="true">
          <div className="audio-drop-overlay-card">
            <strong>Drop Audio or SoundCraft Session</strong>
            <span>Supports .wav, .mp3, .flac, .ogg, .m4a, and .scraftz (100% local)</span>
          </div>
        </div>
      )}

      {/* Inline import/export error & status toast */}
      {inlineToast && (
        <div
          id="audio-inline-toast"
          className={`audio-inline-toast ${inlineToast.kind}`}
          role={inlineToast.kind === 'error' ? 'alert' : 'status'}
        >
          <span>{inlineToast.message}</span>
          <button
            type="button"
            className="audio-inline-toast-close"
            aria-label="Dismiss message"
            onClick={() => setInlineToast(null)}
          >
            ×
          </button>
        </div>
      )}

      {/* Slim Hybrid Bottom Status Bar (30px) */}
      {isHybridLayout && (
        <footer
          id="audio-hybrid-status-bar"
          className="audio-hybrid-status-bar"
          aria-label="Audio Session Status"
        >
          <div className="audio-hybrid-status-left">
            <span className="audio-hybrid-status-name">
              {projectName || 'Untitled Session'}
            </span>
            <span className="audio-hybrid-status-sep" aria-hidden="true">|</span>
            <span className="mono">
              {scTrackCount ?? state.tracks.length}{' '}
              {(scTrackCount ?? state.tracks.length) === 1 ? 'track' : 'tracks'}
            </span>
            <span className="audio-hybrid-status-sep" aria-hidden="true">|</span>
            <span>
              {wasmStatus === 'ready'
                ? 'WASM engine active'
                : wasmStatus === 'loading'
                  ? wasmLoadLabel || 'Loading WASM engine…'
                  : 'React fallback active'}
            </span>
          </div>

          <div className="audio-hybrid-status-right">
            <span className="mono">48 kHz · 32-bit float</span>
            <span className="audio-hybrid-status-sep" aria-hidden="true">|</span>
            <span className="mono">{scBpm ?? state.bpm} BPM</span>
            <span className="audio-hybrid-status-sep" aria-hidden="true">|</span>
            <span>{state.musicalKey}</span>
            <div className="audio-hybrid-status-meters" aria-hidden="true">
              <div className="audio-hybrid-status-meter-track">
                <div
                  className="audio-hybrid-status-meter-fill"
                  style={{
                    width: `${Math.max(isPlaying || scPlaying ? 32 : 18, Math.round(masterStereoLevel.l * 100))}%`,
                  }}
                />
              </div>
              <div className="audio-hybrid-status-meter-track">
                <div
                  className="audio-hybrid-status-meter-fill"
                  style={{
                    width: `${Math.max(isPlaying || scPlaying ? 26 : 14, Math.round(masterStereoLevel.r * 100))}%`,
                  }}
                />
              </div>
            </div>
          </div>
        </footer>
      )}

      {/* Bottom Transport Bar (Fast React UI only) */}
      {!isHybridLayout && !showNativeSoundCraftCanvas && (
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
          masterLoudness={masterLoudness}
          onTogglePlay={() => void handleTogglePlay()}
          onSkipStart={() => handleScrub(0)}
          onSkipEnd={() => handleScrub(totalDurationSec)}
          onToggleLoop={() => {
            const nextLoop = !stateRef.current.loopEnabled;
            if (wasmActiveRef.current) {
              void soundcraftBridgeRef.current?.scSetLoop(nextLoop);
            }
            commitState((prev) => ({ ...prev, loopEnabled: nextLoop }), false);
          }}
          onToggleMetronome={() =>
            commitState(
              (prev) => ({ ...prev, metronomeEnabled: !prev.metronomeEnabled }),
              false,
            )
          }
          onChangeZoom={(zoomPxPerSec) =>
            commitState((prev) => ({ ...prev, zoomPxPerSec }), false)
          }
          onChangeBpm={(bpm) => {
            if (wasmActiveRef.current) {
              void soundcraftBridgeRef.current?.scSetTempo(bpm);
            }
            commitState((prev) => ({ ...prev, bpm }), false);
          }}
          onChangeKey={(musicalKey: MusicalKey) =>
            commitState((prev) => ({ ...prev, musicalKey }), false)
          }
          onChangeMasterVolumeDb={(masterVolumeDb) => {
            if (wasmActiveRef.current) {
              soundcraftBridgeRef.current?.scSetMasterVolumeThrottled(masterVolumeDb);
            }
            commitState((prev) => ({ ...prev, masterVolumeDb }), false);
          }}
        />
      )}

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
