import {
  Suspense,
  lazy,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import {
  createStudioHandoff,
  saveBlobToGleedwaveDrive,
} from '../lib/studioHandoff';
import { useBrainStore } from '../utils/brainStore';
import {
  useStudioProject,
} from '../utils/projectStore';
import type { StudioHandoffState } from '../utils/studioRouter';
import {
  requestAiSongGeneration,
  type AiActionResult,
} from '../audio/aiAudioAdapter';
import {
  decodeBlobToAudioBuffer,
  extractWaveformPeaks,
  saveAudioAsset,
} from '../audio/audioAssetStore';
import { useAudioEntitlements } from '../audio/audioEntitlements';
import { serializeLyricsToSrt } from '../audio/lyricsUtils';
import { encodeAudioBufferToWav } from '../lib/audioCleanup';
import {
  FREE_SOUND_CATALOG,
  ensureProceduralSoundAsset,
  renderDrumPatternToBuffer,
  triggerSynthNote,
  type ProceduralSoundMeta,
} from '../audio/synthAndSounds';
import {
  FX_PRESET_MAP,
  createDefaultAudioProjectState,
  createId,
  normalizeAudioProjectState,
  type AudioClip,
  type AudioStudioProjectState,
  type BottomDockTab,
  type DawTrack,
  type DrumLaneId,
  type DrumPattern,
  type FxPresetId,
  type StyleConsistencyPreset,
  type SynthPresetId,
  type TrackFxConfig,
  type TrackKind,
} from '../audio/types';
import { AudioDawEngine, getProjectEndSeconds } from '../audio/webAudioEngine';
import {
  Check,
  HardDrive,
  Loader2,
  Moon,
  Pause,
  Play,
  Radio,
  Redo2,
  Rocket,
  SkipBack,
  Sparkles,
  Sun,
  Undo2,
} from 'lucide-react';
import {
  getAudioWasmDspStatus,
  loadAudioWasmBundle,
  subscribeAudioWasmDspStatus,
  type WasmDspStatus,
} from '../audio/wasmDspBridge';
import { useStudioPrefs } from '../utils/studioTheme';
import { GleedwaveEmblem } from '../components/GleedwaveBrand';
import {
  StudioModeSwitch,
  type WorkspaceEngineMode,
} from '../components/studio/StudioModeSwitch';
import {
  ProWasmEngineFrame,
  type ProEngineSharedState,
} from '../components/studio/ProWasmEngineFrame';
import { StudioStatusBar } from '../components/studio/StudioStatusBar';
import '../components/studio/studioProWorkspace.css';
import { BottomInstrumentDock } from '../audio/components/BottomInstrumentDock';
import {
  AudioLeftPanel,
  type AudioRailToolId,
} from '../audio/components/AudioLeftPanel';
import { AudioWaveformStage } from '../audio/components/AudioWaveformStage';
import {
  SoundCraftProEnginePanel,
  type LoudnessTargetId,
} from '../audio/components/SoundCraftProEnginePanel';
import { LazyStockPhotoPicker } from '../components/LazyStockPhotoPicker';
import { fetchStockPhotoAsDataUrl, type StockPhoto } from '../lib/stockPhotos';
import '../audio/audioStudio.css';

const AudioExportModal = lazy(() =>
  import('../audio/components/AudioExportModal').then((m) => ({
    default: m.AudioExportModal,
  })),
);

const MAX_HISTORY = 35;
const AUDIO_COVER_ART_STORAGE_KEY = 'gleedwave.audio.coverArt.v1';

interface AudioCoverArt {
  dataUrl: string;
  title: string;
}

const TRACK_COLORS: Record<TrackKind, string> = {
  audio: '#0ea5e9',
  instrument: '#6366f1',
  drums: '#ef4444',
  vocal: '#14b8a6',
};

export default function AudioPage() {
  const navigate = useNavigate();
  const location = useLocation();
  const { activeKit } = useBrainStore();
  const { entitlements } = useAudioEntitlements();

  const {
    projectName,
    setProjectName,
    data: rawState,
    setData: setProjectData,
    saveStatus,
  } = useStudioProject<AudioStudioProjectState>({
    toolId: 'audio',
    defaultName: 'Sunset Studio Mix',
    initialData: createDefaultAudioProjectState(),
    schemaVersion: 2,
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

  // Undo / Redo History Stacks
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

  // UI Selection, Theme & Pro Mode State
  const { prefs: studioPrefs, toggleTheme } = useStudioPrefs();
  const [engineMode, setEngineMode] = useState<WorkspaceEngineMode>('fast');
  const [proEngineStatus, setProEngineStatus] = useState<
    'idle' | 'loading' | 'ready' | 'error'
  >('idle');
  const [leftRailTool, setLeftRailTool] = useState<AudioRailToolId>('tracks');
  const [loudnessTarget, setLoudnessTarget] = useState<LoudnessTargetId>(-14);
  const [masterLevel, setMasterLevel] = useState(0);
  const [selectedTrackId, setSelectedTrackId] = useState<string | null>('trk-lead');
  const [selectedClipId, setSelectedClipId] = useState<string | null>('clip-starter-chords');
  const [dockOpen, setDockOpen] = useState(false);
  const [dockTab, setDockTab] = useState<BottomDockTab>('synth');
  const [synthPreset, setSynthPreset] = useState<SynthPresetId>('electric-piano');
  const [exportOpen, setExportOpen] = useState(false);
  const [coverArtPickerOpen, setCoverArtPickerOpen] = useState(false);
  const [coverArt, setCoverArt] = useState<AudioCoverArt | null>(() => {
    if (typeof window === 'undefined') return null;
    try {
      const raw = window.localStorage.getItem(AUDIO_COVER_ART_STORAGE_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as Partial<AudioCoverArt>;
      if (typeof parsed.dataUrl === 'string' && parsed.dataUrl) {
        return {
          dataUrl: parsed.dataUrl,
          title: typeof parsed.title === 'string' ? parsed.title : 'Cover Art',
        };
      }
    } catch {
      // Ignore invalid cover art cache
    }
    return null;
  });

  // Playback & Engine State
  const engineRef = useRef<AudioDawEngine | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [currentTimeSec, setCurrentTimeSec] = useState(0);
  const [activeDrumStep, setActiveDrumStep] = useState(-1);
  const [handoffBusy, setHandoffBusy] = useState(false);
  const [aiBusy, setAiBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    if (!isPlaying) {
      setMasterLevel(0);
      return;
    }
    const id = window.setInterval(() => {
      setMasterLevel(engineRef.current?.getMasterLevel() ?? 0);
    }, 65);
    return () => window.clearInterval(id);
  }, [isPlaying]);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3400);
  }, []);

  const getEngine = useCallback(() => {
    if (!engineRef.current) {
      engineRef.current = new AudioDawEngine();
    }
    return engineRef.current;
  }, []);

  const [dspStatus, setDspStatus] = useState<WasmDspStatus>(() => getAudioWasmDspStatus());

  useEffect(() => {
    const unsubscribe = subscribeAudioWasmDspStatus(setDspStatus);
    void loadAudioWasmBundle();
    return unsubscribe;
  }, []);

  useEffect(() => {
    engineRef.current?.syncLiveTrackParams(state.tracks);
  }, [state.tracks]);

  useEffect(() => {
    return () => {
      engineRef.current?.dispose();
      engineRef.current = null;
      if (toastTimerRef.current !== null) {
        window.clearTimeout(toastTimerRef.current);
      }
    };
  }, []);

  const totalDurationSec = useMemo(() => getProjectEndSeconds(state), [state]);

  // Keep master volume synced in real time
  useEffect(() => {
    engineRef.current?.setMasterVolumeDb(state.masterVolumeDb);
  }, [state.masterVolumeDb]);

  // Playhead animation loop
  useEffect(() => {
    if (!isPlaying) return;
    let rafId = 0;
    const tick = () => {
      const eng = engineRef.current;
      if (!eng) return;
      const t = eng.getCurrentTimeSec();
      const s = stateRef.current;
      const limit = s.loopEnabled ? s.loopEndSec : getProjectEndSeconds(s);
      if (t >= limit) {
        if (s.loopEnabled) {
          setCurrentTimeSec(s.loopStartSec);
          void eng.startPlayback(s, s.loopStartSec, setActiveDrumStep);
        } else {
          eng.stop();
          setIsPlaying(false);
          setActiveDrumStep(-1);
          setCurrentTimeSec(0);
          return;
        }
      } else {
        setCurrentTimeSec(t);
      }
      rafId = requestAnimationFrame(tick);
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying]);

  const handleTogglePlay = useCallback(async () => {
    const eng = getEngine();
    if (isPlaying) {
      eng.stop();
      setIsPlaying(false);
      setActiveDrumStep(-1);
      return;
    }
    const startAt =
      stateRef.current.loopEnabled &&
      (currentTimeSec < stateRef.current.loopStartSec ||
        currentTimeSec >= stateRef.current.loopEndSec)
        ? stateRef.current.loopStartSec
        : currentTimeSec;
    await eng.startPlayback(stateRef.current, startAt, setActiveDrumStep);
    setIsPlaying(true);
  }, [getEngine, isPlaying, currentTimeSec]);

  const handleSeek = useCallback(
    (sec: number) => {
      const clamped = Math.max(0, sec);
      setCurrentTimeSec(clamped);
      if (isPlaying) {
        void getEngine().startPlayback(stateRef.current, clamped, setActiveDrumStep);
      }
    },
    [isPlaying, getEngine],
  );

  const handleSkipStart = useCallback(() => {
    handleSeek(0);
  }, [handleSeek]);

  // Import local audio files (.mp3, .wav, .flac, .ogg, .m4a)
  const ingestAudioFiles = useCallback(
    async (files: FileList | File[], targetTrackId?: string, startSec?: number) => {
      const list = Array.from(files);
      if (list.length === 0) return;

      const ctx = getEngine().ensureContext() ?? new OfflineAudioContext(2, 44100, 44100);
      for (const file of list) {
        try {
          const decoded = await decodeBlobToAudioBuffer(file, ctx);
          const assetId = createId('asset');
          const peaks = extractWaveformPeaks(decoded, 64);
          const durationSec = Number(Math.max(0.25, decoded.duration).toFixed(2));
          await saveAudioAsset(
            {
              id: assetId,
              name: file.name,
              mime: file.type || 'audio/wav',
              blob: file,
              durationSec,
              peaks,
              updatedAt: Date.now(),
            },
            decoded,
          );

          const clipName = file.name.replace(/\.[^.]+$/, '') || file.name;
          const destTrackId =
            targetTrackId ??
            selectedTrackId ??
            stateRef.current.tracks[0]?.id ??
            'trk-audio';
          const destTrack = stateRef.current.tracks.find((t) => t.id === destTrackId);
          const insertStart = startSec ?? Number(currentTimeSec.toFixed(2));
          const newClipId = createId('clip');

          commitState((prev) => ({
            ...prev,
            clips: [
              ...prev.clips,
              {
                id: newClipId,
                trackId: destTrackId,
                name: clipName,
                assetId,
                startSec: insertStart,
                durationSec,
                trimOffsetSec: 0,
                sourceDurationSec: durationSec,
                fadeInSec: 0.03,
                fadeOutSec: 0.08,
                gainDb: 0,
                pitchSemitones: 0,
                playbackRate: 1,
                reversed: false,
                color: destTrack?.color ?? '#0ea5e9',
                peaks,
              },
            ],
            libraryItems: [
              {
                id: createId('lib'),
                assetId,
                name: clipName,
                category: 'Upload',
                source: 'upload',
                durationSec,
                bpm: prev.bpm,
                musicalKey: prev.musicalKey,
                starred: false,
                peaks,
                createdAt: Date.now(),
                mime: file.type || 'audio/wav',
              },
              ...prev.libraryItems,
            ],
          }));

          setSelectedClipId(newClipId);
          setSelectedTrackId(destTrackId);
          showToast(`Imported "${file.name}" (${durationSec.toFixed(1)}s) onto timeline.`);
        } catch {
          showToast(`Could not decode "${file.name}". Try WAV, MP3, OGG, FLAC, or M4A.`);
        }
      }
    },
    [getEngine, selectedTrackId, currentTimeSec, commitState, showToast],
  );

  // Consume uploaded file from StudioHome navigation state
  const consumedNavRef = useRef(false);
  useEffect(() => {
    if (consumedNavRef.current) return;
    const handoff = location.state as StudioHandoffState | null;
    if (handoff?.studioFile) {
      consumedNavRef.current = true;
      void ingestAudioFiles([handoff.studioFile]);
    }
  }, [location.state, ingestAudioFiles]);

  // Add built-in procedural sound from Free Library
  const handleAddProceduralSound = useCallback(
    async (sound: ProceduralSoundMeta, trackIdOverride?: string, startSecOverride?: number) => {
      const rendered = await ensureProceduralSoundAsset(sound.id, stateRef.current.bpm);
      const targetTrack =
        (trackIdOverride
          ? stateRef.current.tracks.find((t) => t.id === trackIdOverride)
          : undefined) ??
        stateRef.current.tracks.find((t) =>
          sound.category === 'Drums' ? t.kind === 'drums' : t.id === selectedTrackId,
        ) ??
        stateRef.current.tracks[0];
      if (!targetTrack) return;

      const clipId = createId('clip');
      const startAt = startSecOverride ?? Number(currentTimeSec.toFixed(2));

      commitState((prev) => ({
        ...prev,
        activeView: 'timeline',
        clips: [
          ...prev.clips,
          {
            id: clipId,
            trackId: targetTrack.id,
            name: sound.name,
            assetId: sound.id,
            startSec: startAt,
            durationSec: rendered.durationSec,
            trimOffsetSec: 0,
            sourceDurationSec: rendered.durationSec,
            fadeInSec: 0.02,
            fadeOutSec: 0.08,
            gainDb: 0,
            pitchSemitones: 0,
            playbackRate: 1,
            reversed: false,
            color: sound.color,
            peaks: rendered.peaks,
          },
        ],
      }));
      setSelectedTrackId(targetTrack.id);
      setSelectedClipId(clipId);
      showToast(`Added "${sound.name}" to ${targetTrack.name}.`);
    },
    [selectedTrackId, currentTimeSec, commitState, showToast],
  );

  const handleDropSoundOnTrack = useCallback(
    async (trackId: string, soundId: string, startSec: number) => {
      const found = FREE_SOUND_CATALOG.find((s) => s.id === soundId);
      if (found) {
        await handleAddProceduralSound(found, trackId, startSec);
      }
    },
    [handleAddProceduralSound],
  );

  // Bounce Synth Phrase to Timeline
  const handleBounceSynthPhrase = useCallback(
    async (preset: SynthPresetId, notes: number[]) => {
      const phrase = notes.length > 0 ? notes : [60, 64, 67, 71, 72, 67, 64, 60];
      const stepSec = 60 / Math.max(40, stateRef.current.bpm) / 2;
      const totalSec = Math.max(2, phrase.length * stepSec + 0.5);
      const sampleRate = 44100;
      const offline = new OfflineAudioContext(2, Math.ceil(totalSec * sampleRate), sampleRate);
      phrase.forEach((midi, idx) => {
        triggerSynthNote(offline, offline.destination, preset, midi, idx * stepSec, stepSec * 0.9, 0.78);
      });
      const buf = await offline.startRendering();
      const blob = encodeAudioBufferToWav(buf);
      const peaks = extractWaveformPeaks(buf, 64);
      const assetId = createId('synth');
      const dur = Number(buf.duration.toFixed(2));
      const clipName = `Synth ${preset.replace('-', ' ')}`;

      await saveAudioAsset(
        {
          id: assetId,
          name: `${clipName}.wav`,
          mime: 'audio/wav',
          blob,
          durationSec: dur,
          peaks,
          updatedAt: Date.now(),
        },
        buf,
      );

      const targetTrack =
        stateRef.current.tracks.find((t) => t.kind === 'instrument') ??
        stateRef.current.tracks[0];
      if (!targetTrack) return;
      const clipId = createId('clip');

      commitState((prev) => ({
        ...prev,
        activeView: 'timeline',
        clips: [
          ...prev.clips,
          {
            id: clipId,
            trackId: targetTrack.id,
            name: clipName,
            assetId,
            startSec: Number(currentTimeSec.toFixed(2)),
            durationSec: dur,
            trimOffsetSec: 0,
            sourceDurationSec: dur,
            fadeInSec: 0.02,
            fadeOutSec: 0.12,
            gainDb: 0,
            pitchSemitones: 0,
            playbackRate: 1,
            reversed: false,
            color: '#6366f1',
            peaks,
          },
        ],
        libraryItems: [
          {
            id: createId('lib'),
            assetId,
            name: clipName,
            category: 'Synth',
            source: 'procedural',
            durationSec: dur,
            bpm: prev.bpm,
            musicalKey: prev.musicalKey,
            starred: false,
            peaks,
            createdAt: Date.now(),
            mime: 'audio/wav',
          },
          ...prev.libraryItems,
        ],
      }));
      setSelectedTrackId(targetTrack.id);
      setSelectedClipId(clipId);
      showToast(`Bounced "${clipName}" (${dur}s) onto ${targetTrack.name}.`);
    },
    [currentTimeSec, commitState, showToast],
  );

  // Bounce 16-Step Drum Pattern to Timeline
  const handleBounceDrumPattern = useCallback(async () => {
    const buf = await renderDrumPatternToBuffer(
      stateRef.current.drumPattern,
      stateRef.current.bpm,
      2,
    );
    const blob = encodeAudioBufferToWav(buf);
    const peaks = extractWaveformPeaks(buf, 64);
    const assetId = createId('drums');
    const dur = Number(buf.duration.toFixed(2));
    const clipName = `Drum Pattern ${stateRef.current.bpm} BPM`;

    await saveAudioAsset(
      {
        id: assetId,
        name: `${clipName}.wav`,
        mime: 'audio/wav',
        blob,
        durationSec: dur,
        peaks,
        updatedAt: Date.now(),
      },
      buf,
    );

    const targetTrack =
      stateRef.current.tracks.find((t) => t.kind === 'drums') ??
      stateRef.current.tracks[0];
    if (!targetTrack) return;
    const clipId = createId('clip');

    commitState((prev) => ({
      ...prev,
      activeView: 'timeline',
      clips: [
        ...prev.clips,
        {
          id: clipId,
          trackId: targetTrack.id,
          name: clipName,
          assetId,
          startSec: Number(currentTimeSec.toFixed(2)),
          durationSec: dur,
          trimOffsetSec: 0,
          sourceDurationSec: dur,
          fadeInSec: 0.01,
          fadeOutSec: 0.06,
          gainDb: 0,
          pitchSemitones: 0,
          playbackRate: 1,
          reversed: false,
          color: '#ef4444',
          peaks,
        },
      ],
      libraryItems: [
        {
          id: createId('lib'),
          assetId,
          name: clipName,
          category: 'Drums',
          source: 'procedural',
          durationSec: dur,
          bpm: prev.bpm,
          musicalKey: prev.musicalKey,
          starred: false,
          peaks,
          createdAt: Date.now(),
          mime: 'audio/wav',
        },
        ...prev.libraryItems,
      ],
    }));
    setSelectedTrackId(targetTrack.id);
    setSelectedClipId(clipId);
    showToast(`Bounced 16-step drum pattern (${dur}s) onto ${targetTrack.name}.`);
  }, [currentTimeSec, commitState, showToast]);

  // Mic Recording Completed -> Drop directly onto record-armed track
  const handleMicRecordingComplete = useCallback(
    async (blob: Blob, name: string) => {
      const ctx = getEngine().ensureContext() ?? new OfflineAudioContext(2, 44100, 44100);
      try {
        const decoded = await decodeBlobToAudioBuffer(blob, ctx);
        const assetId = createId('mic');
        const peaks = extractWaveformPeaks(decoded, 64);
        const dur = Number(Math.max(0.25, decoded.duration).toFixed(2));
        await saveAudioAsset(
          {
            id: assetId,
            name,
            mime: blob.type || 'audio/webm',
            blob,
            durationSec: dur,
            peaks,
            updatedAt: Date.now(),
          },
          decoded,
        );

        const armed =
          stateRef.current.tracks.find((t) => t.recordArmed) ??
          stateRef.current.tracks.find((t) => t.id === selectedTrackId) ??
          stateRef.current.tracks[0];
        if (!armed) return;
        const clipId = createId('clip');

        commitState((prev) => ({
          ...prev,
          clips: [
            ...prev.clips,
            {
              id: clipId,
              trackId: armed.id,
              name: name.replace(/\.[^.]+$/, ''),
              assetId,
              startSec: Number(currentTimeSec.toFixed(2)),
              durationSec: dur,
              trimOffsetSec: 0,
              sourceDurationSec: dur,
              fadeInSec: 0.03,
              fadeOutSec: 0.08,
              gainDb: 0,
              pitchSemitones: 0,
              playbackRate: 1,
              reversed: false,
              color: armed.color,
              peaks,
            },
          ],
          libraryItems: [
            {
              id: createId('lib'),
              assetId,
              name: name.replace(/\.[^.]+$/, ''),
              category: 'Mic Take',
              source: 'recorded',
              durationSec: dur,
              bpm: prev.bpm,
              musicalKey: prev.musicalKey,
              starred: false,
              peaks,
              createdAt: Date.now(),
              mime: blob.type || 'audio/webm',
            },
            ...prev.libraryItems,
          ],
        }));
        setSelectedTrackId(armed.id);
        setSelectedClipId(clipId);
        showToast(`Dropped mic take "${name}" (${dur}s) onto ${armed.name}.`);
      } catch {
        showToast('Could not decode recorded microphone audio.');
      }
    },
    [getEngine, selectedTrackId, currentTimeSec, commitState, showToast],
  );

  // Split selected clip at playhead (or midpoint if playhead is outside clip)
  const handleSplitSelectedClip = useCallback(() => {
    if (!selectedClipId) return;
    const clip = stateRef.current.clips.find((c) => c.id === selectedClipId);
    if (!clip || clip.durationSec < 0.5) return;

    const splitAt =
      currentTimeSec > clip.startSec + 0.15 &&
      currentTimeSec < clip.startSec + clip.durationSec - 0.15
        ? Number(currentTimeSec.toFixed(2))
        : Number((clip.startSec + clip.durationSec / 2).toFixed(2));

    const leftDur = Number((splitAt - clip.startSec).toFixed(2));
    const rightDur = Number((clip.durationSec - leftDur).toFixed(2));
    const ratio = leftDur / clip.durationSec;
    const splitPeakIdx = Math.max(
      2,
      Math.min(clip.peaks.length - 2, Math.round(clip.peaks.length * ratio)),
    );

    const rightClipId = createId('clip');
    const leftClip: AudioClip = {
      ...clip,
      durationSec: leftDur,
      fadeOutSec: Math.min(clip.fadeOutSec, leftDur * 0.4),
      peaks: clip.peaks.slice(0, splitPeakIdx),
    };
    const rightClip: AudioClip = {
      ...clip,
      id: rightClipId,
      name: `${clip.name} (2)`,
      startSec: splitAt,
      durationSec: rightDur,
      trimOffsetSec: Number((clip.trimOffsetSec + leftDur * clip.playbackRate).toFixed(2)),
      fadeInSec: Math.min(clip.fadeInSec, rightDur * 0.4),
      peaks: clip.peaks.slice(splitPeakIdx),
    };

    commitState((prev) => ({
      ...prev,
      clips: prev.clips.flatMap((c) => (c.id === clip.id ? [leftClip, rightClip] : [c])),
    }));
    setSelectedClipId(rightClipId);
    showToast(`Split "${clip.name}" at ${splitAt.toFixed(2)}s.`);
  }, [selectedClipId, currentTimeSec, commitState, showToast]);

  // Global DAW Keyboard Shortcuts (Space, Undo/Redo, B / Cmd+K split, Home)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isText =
        target?.tagName === 'INPUT' ||
        target?.tagName === 'TEXTAREA' ||
        target?.tagName === 'SELECT';

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'z') {
        if (!isText) {
          e.preventDefault();
          if (e.shiftKey) handleRedo();
          else handleUndo();
        }
        return;
      }

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k' && selectedClipId && stateRef.current.activeView === 'timeline') {
        e.preventDefault();
        e.stopPropagation();
        handleSplitSelectedClip();
        return;
      }

      if (isText) return;

      if (e.code === 'Space') {
        e.preventDefault();
        void handleTogglePlay();
      } else if (e.key.toLowerCase() === 'b' && !e.metaKey && !e.ctrlKey && selectedClipId) {
        e.preventDefault();
        handleSplitSelectedClip();
      } else if (e.key === 'Home') {
        e.preventDefault();
        handleSkipStart();
      }
    };
    window.addEventListener('keydown', onKeyDown, true);
    return () => window.removeEventListener('keydown', onKeyDown, true);
  }, [handleUndo, handleRedo, handleTogglePlay, handleSplitSelectedClip, handleSkipStart, selectedClipId]);

  // AI Adapter Handlers (Honest Free/Paid gating — never fakes generation)
  const handleAiSongGenerate = useCallback(
    async (req: {
      mode: 'vibe' | 'lyrics';
      prompt: string;
      lyrics: string;
      instrumentalOnly: boolean;
      durationSec: number;
      stylePreset: StyleConsistencyPreset;
    }): Promise<AiActionResult> => {
      setAiBusy(true);
      try {
        const res = await requestAiSongGeneration(entitlements, {
          mode: req.mode,
          prompt: req.prompt,
          lyrics: req.lyrics,
          instrumentalOnly: req.instrumentalOnly,
          durationSec: req.durationSec,
          stylePresetLabel: req.stylePreset.label,
          styleTags: req.stylePreset.tags,
          vocalStyle: req.stylePreset.vocalStyle,
          variations: 2,
          bpm: stateRef.current.bpm,
          musicalKey: stateRef.current.musicalKey,
        });
        showToast(res.message);
        return res;
      } finally {
        setAiBusy(false);
      }
    },
    [entitlements, showToast],
  );

  const handleAiQuickPrompt = useCallback(
    async (promptText: string) => {
      setLeftRailTool('ai');
      await handleAiSongGenerate({
        mode: 'vibe',
        prompt: promptText,
        lyrics: '',
        instrumentalOnly: true,
        durationSec: 16,
        stylePreset: {
          id: 'studio-ai',
          label: 'Studio AI Stem',
          tags: promptText,
          vocalStyle: 'Instrumental',
        },
      });
    },
    [handleAiSongGenerate],
  );

  // Studio Handoffs (Lazy-loaded exporters)
  const handleSendToCut = useCallback(async () => {
    setHandoffBusy(true);
    try {
      showToast('Rendering master WAV + synced lyrics for /cut…');
      const { exportMixdownWav, slugifyFilename } = await import('../audio/audioExporter');
      const wavBlob = await exportMixdownWav(stateRef.current);
      const slug = slugifyFilename(projectName, 'gleedwave-mix');
      const srtText = serializeLyricsToSrt(
        stateRef.current.lyrics,
        getProjectEndSeconds(stateRef.current),
      );

      // Stage synced SRT lyrics cleanly for CutPage captions pickup without altering studioHandoff.ts
      try {
        if (srtText.trim().length > 0) {
          window.sessionStorage.setItem('gleedwave_audio_handoff_srt', srtText);
        }
      } catch {
        // Ignore sessionStorage restrictions
      }

      const id = await createStudioHandoff({
        sourceTool: 'audio',
        targetTool: 'cut',
        mode: 'media',
        name: `${slug}.wav`,
        blob: wavBlob,
      });
      navigate(`/cut?handoff=${encodeURIComponent(id)}`);
    } finally {
      setHandoffBusy(false);
    }
  }, [projectName, navigate, showToast]);

  const handleDesignCoverArt = useCallback(async () => {
    setHandoffBusy(true);
    try {
      const { renderCoverArtStarterBlob, slugifyFilename } = await import(
        '../audio/audioExporter'
      );
      const primaryColor = activeKit?.primaryColor ?? '#2563eb';
      const secondaryColor = activeKit?.secondaryColor ?? '#0ea5e9';
      const peaks = stateRef.current.clips[0]?.peaks ?? [];
      const pngBlob = await renderCoverArtStarterBlob(
        projectName || 'Gleedwave Track',
        `${stateRef.current.bpm} BPM · ${stateRef.current.musicalKey}`,
        peaks,
        primaryColor,
        secondaryColor,
      );
      const slug = slugifyFilename(projectName, 'cover-art');
      const id = await createStudioHandoff({
        sourceTool: 'audio',
        targetTool: 'canvas',
        mode: 'background',
        name: `${slug}-cover.png`,
        blob: pngBlob,
        width: 1080,
        height: 1080,
      });
      navigate(`/design/edit?handoff=${encodeURIComponent(id)}`);
    } finally {
      setHandoffBusy(false);
    }
  }, [activeKit, projectName, navigate]);

  const handleSaveToDrive = useCallback(async () => {
    setHandoffBusy(true);
    try {
      const { exportMixdownWav, slugifyFilename } = await import('../audio/audioExporter');
      const wavBlob = await exportMixdownWav(stateRef.current);
      const slug = slugifyFilename(projectName, 'gleedwave-audio');
      const result = await saveBlobToGleedwaveDrive(wavBlob, `${slug}.wav`);
      showToast(result.message);
    } finally {
      setHandoffBusy(false);
    }
  }, [projectName, showToast]);

  // Track & Clip Mutators
  const selectedTrack =
    state.tracks.find((t) => t.id === selectedTrackId) ?? state.tracks[0] ?? null;
  const armedTrack =
    state.tracks.find((t) => t.recordArmed) ?? selectedTrack ?? state.tracks[0];

  const handleUpdateTrack = useCallback(
    (trackId: string, patch: Partial<DawTrack>) => {
      commitState(
        (prev) => ({
          ...prev,
          tracks: prev.tracks.map((t) => (t.id === trackId ? { ...t, ...patch } : t)),
        }),
        false,
      );
    },
    [commitState],
  );

  const handleUpdateTrackFx = useCallback(
    (trackId: string, patch: Partial<TrackFxConfig>) => {
      commitState(
        (prev) => ({
          ...prev,
          tracks: prev.tracks.map((t) =>
            t.id === trackId ? { ...t, fx: { ...t.fx, ...patch } } : t,
          ),
        }),
        false,
      );
    },
    [commitState],
  );

  const handleApplyFxPreset = useCallback(
    (trackId: string, preset: FxPresetId) => {
      commitState((prev) => ({
        ...prev,
        tracks: prev.tracks.map((t) =>
          t.id === trackId ? { ...t, fx: { ...FX_PRESET_MAP[preset].config } } : t,
        ),
      }));
      showToast(`Applied "${FX_PRESET_MAP[preset].label}" FX preset.`);
    },
    [commitState, showToast],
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

  const handleAddTrack = useCallback(
    (kind: TrackKind) => {
      const id = createId('trk');
      const count = stateRef.current.tracks.length + 1;
      const label =
        kind === 'instrument'
          ? `Synth ${count}`
          : kind === 'drums'
            ? `Drums ${count}`
            : kind === 'vocal'
              ? `Vocal ${count}`
              : `Audio ${count}`;
      commitState((prev) => ({
        ...prev,
        tracks: [
          ...prev.tracks,
          {
            id,
            name: label,
            kind,
            color: TRACK_COLORS[kind],
            volumeDb: 0,
            pan: 0,
            muted: false,
            solo: false,
            recordArmed: false,
            locked: false,
            synthPreset: kind === 'instrument' ? 'electric-piano' : undefined,
            fx: { ...FX_PRESET_MAP.flat.config },
          },
        ],
      }));
      setSelectedTrackId(id);
      showToast(`Added track "${label}".`);
    },
    [commitState, showToast],
  );

  const handleDeleteTrack = useCallback(
    (trackId: string) => {
      commitState((prev) => ({
        ...prev,
        tracks: prev.tracks.filter((t) => t.id !== trackId),
        clips: prev.clips.filter((c) => c.trackId !== trackId),
      }));
      if (selectedTrackId === trackId) setSelectedTrackId(null);
    },
    [commitState, selectedTrackId],
  );

  const handleUpdateDrumPattern = useCallback(
    (next: DrumPattern) => {
      commitState((prev) => ({ ...prev, drumPattern: next }), false);
    },
    [commitState],
  );

  const handleSelectCoverArtPhoto = useCallback(
    async (photo: StockPhoto) => {
      const { dataUrl } = await fetchStockPhotoAsDataUrl(photo);
      const nextCover: AudioCoverArt = {
        dataUrl,
        title: photo.title,
      };
      setCoverArt(nextCover);
      try {
        window.localStorage.setItem(
          AUDIO_COVER_ART_STORAGE_KEY,
          JSON.stringify(nextCover),
        );
      } catch {
        // Ignore storage quota errors
      }
      showToast(`Updated cover art: "${photo.title}".`);
    },
    [showToast],
  );

  const formatSmpte = (sec: number): string => {
    const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
    const hrs = Math.floor(safe / 3600);
    const mins = Math.floor((safe % 3600) / 60);
    const secs = Math.floor(safe % 60);
    const frames = Math.floor((safe % 1) * 30);
    return `${String(hrs).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}:${String(frames).padStart(2, '0')}`;
  };

  const effectiveDark = studioPrefs.theme === 'dark';
  const isolated = typeof window !== 'undefined' && Boolean(window.crossOriginIsolated);

  const audioProSharedState: ProEngineSharedState = {
    route: '/audio',
    projectName,
    theme: effectiveDark ? 'dark' : 'light',
    playheadSec: currentTimeSec,
    totalDurationSec,
    bpm: state.bpm,
    musicalKey: state.musicalKey,
    mediaCount: state.libraryItems.length,
    clips: state.clips.map((c) => {
      const trk = state.tracks.find((t) => t.id === c.trackId);
      return {
        id: c.id,
        name: c.name,
        track: trk?.name ?? c.trackId,
        startSec: c.startSec,
        durationSec: c.durationSec,
        kind: trk?.kind ?? 'audio',
      };
    }),
  };

  return (
    <div
      className={`as-shell gw-pro-shell ${effectiveDark ? 'gw-dark' : 'gw-light'}`}
      data-audio-tier={entitlements.tier}
      data-dsp-engine={dspStatus.mode}
      data-dsp-source={dspStatus.source ?? 'none'}
      data-engine-mode={engineMode}
    >
      {/* 1. Unified Pro Top Header Bar (Identical structure to /cut) */}
      <header className="gw-pro-topbar" aria-label="Gleedwave Audio Header">
        <div className="gw-topbar-left">
          <button
            id="audio-back-home-btn"
            type="button"
            className="gw-brand-btn"
            title="Back to Gleedwave Studio Home"
            onClick={() => navigate('/')}
          >
            <GleedwaveEmblem size={24} />
            <span className="gw-brand-meta">
              <span className="gw-brand-name">Gleedwave Studio</span>
              <span className="gw-brand-sub">Audio DAW</span>
            </span>
          </button>

          <span className="gw-topbar-sep" aria-hidden="true" />

          <div className="gw-proj-group">
            <input
              id="audio-project-name-input"
              type="text"
              className="gw-proj-input"
              value={projectName}
              onChange={(e) => setProjectName(e.target.value)}
              aria-label="Audio Project Title"
              placeholder="Untitled Mix"
            />
            <span
              id="audio-r2-saved-badge"
              className="gw-r2-badge"
              title="Project synced locally & ready for R2 Drive"
            >
              {saveStatus === 'saving' ? (
                <Loader2 size={10} className="spin" />
              ) : (
                <Check size={10} />
              )}
              <span>Saved to R2 Drive</span>
            </span>
          </div>

          <div className="gw-hdr-cluster" role="group" aria-label="Undo and Redo">
            <button
              id="audio-header-undo-btn"
              type="button"
              className="gw-hdr-icon-btn"
              title="Undo (Cmd/Ctrl+Z)"
              aria-label="Undo"
              onClick={handleUndo}
              disabled={undoStack.length === 0}
            >
              <Undo2 size={13} />
            </button>
            <button
              id="audio-header-redo-btn"
              type="button"
              className="gw-hdr-icon-btn"
              title="Redo (Cmd/Ctrl+Shift+Z)"
              aria-label="Redo"
              onClick={handleRedo}
              disabled={redoStack.length === 0}
            >
              <Redo2 size={13} />
            </button>
          </div>

          <span
            id="audio-live-timecode"
            className="gw-timecode-pill"
            title={`${state.bpm} BPM · ${state.musicalKey}`}
          >
            {formatSmpte(currentTimeSec)}
          </span>

          <div className="gw-hdr-cluster" role="group" aria-label="Transport Controls">
            <button
              id="audio-hdr-skip-start"
              type="button"
              className="gw-hdr-icon-btn"
              title="Jump to Start"
              aria-label="Jump to Start"
              onClick={handleSkipStart}
            >
              <SkipBack size={12} />
            </button>
            <button
              id="audio-hdr-play-btn"
              type="button"
              className={`gw-hdr-icon-btn ${isPlaying ? 'play-active' : ''}`}
              title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              onClick={() => void handleTogglePlay()}
            >
              {isPlaying ? <Pause size={12} /> : <Play size={12} />}
            </button>
            <button
              id="audio-hdr-record-btn"
              type="button"
              className={`gw-hdr-icon-btn ${isRecording ? 'rec-active' : ''}`}
              title="Record Voice / Mic onto A1"
              aria-label="Record Mic"
              onClick={() => {
                setEngineMode('fast');
                setDockOpen(true);
                setDockTab('mic');
              }}
            >
              <Radio size={12} />
            </button>
          </div>
        </div>

        {/* Center: Identical Fast Mode / Pro Mode (SoundCraft) Segmented Pill Toggle */}
        <div className="gw-topbar-center">
          <StudioModeSwitch
            idPrefix="audio"
            mode={engineMode}
            proEngineName="SoundCraft"
            proStatus={proEngineStatus}
            preservedMediaCount={state.clips.length}
            onChange={(next) => {
              setEngineMode(next);
              showToast(
                next === 'pro'
                  ? `Switched to Pro Mode (SoundCraft WASM via R2) — ${state.clips.length} clips preserved.`
                  : 'Switched to Fast Mode — instant browser multi-track stage active.',
              );
            }}
          />
        </div>

        <div className="gw-topbar-right">
          <button
            id="audio-ai-generate-btn"
            type="button"
            className="gw-hdr-action-btn ai"
            title="AI Stem & Backing Track Generator"
            onClick={() => {
              setEngineMode('fast');
              setLeftRailTool('ai');
            }}
          >
            <Sparkles size={13} />
            <span className="gw-hide-sm">AI Generate</span>
          </button>

          <button
            id="audio-connect-drive-btn"
            type="button"
            className="gw-hdr-action-btn"
            disabled={handoffBusy}
            title="Save mix & stems to Gleedwave R2 Drive"
            onClick={() => void handleSaveToDrive()}
          >
            <HardDrive size={13} />
            <span className="gw-hide-sm">Connect Drive</span>
          </button>

          <button
            id="audio-dark-mode-toggle"
            type="button"
            className="gw-hdr-icon-btn"
            title={effectiveDark ? 'Switch to Light Theme' : 'Switch to Dark Theme'}
            aria-label={effectiveDark ? 'Switch to Light Theme' : 'Switch to Dark Theme'}
            onClick={toggleTheme}
          >
            {effectiveDark ? <Sun size={14} /> : <Moon size={14} />}
          </button>

          <button
            id="audio-export-btn"
            type="button"
            className="gw-hdr-action-btn primary"
            onClick={() => setExportOpen(true)}
            title="Deliver & Export WAV, MP3, or send to Gleedwave Cut"
          >
            <Rocket size={13} />
            <span>Deliver &amp; Export</span>
          </button>
        </div>
      </header>

      {/* Pro Mode: Full SoundCraft WASM Engine streamed from R2 */}
      {engineMode === 'pro' && (
        <ProWasmEngineFrame
          engineId="audio-full"
          engineLabel="SoundCraft"
          sharedState={audioProSharedState}
          onStatusChange={setProEngineStatus}
          onReturnFastMode={() => setEngineMode('fast')}
        />
      )}

      {/* 2. Fast Mode Clean 3-Panel Pro Workspace (kept mounted when in Pro Mode to preserve active audio clips) */}
      <div
        className="gw-audio-main"
        style={{ display: engineMode === 'pro' ? 'none' : 'flex' }}
      >
        {/* Left Vertical Icon Rail + Audio Library / Presets / Cover Art (<StockPhotoPicker />) */}
        <AudioLeftPanel
          activeTool={leftRailTool}
          onChangeTool={setLeftRailTool}
          libraryItems={state.libraryItems}
          coverArtUrl={coverArt?.dataUrl ?? null}
          coverArtTitle={coverArt?.title ?? null}
          loudnessTarget={loudnessTarget}
          aiBusy={aiBusy}
          onUploadFiles={(files) => void ingestAudioFiles(files)}
          onAuditionSound={(assetId) => void getEngine().auditionAsset(assetId, state.bpm)}
          onAddProceduralToTimeline={(sound) => void handleAddProceduralSound(sound)}
          onAddLibraryItemToTimeline={(item) => {
            const target = selectedTrack ?? state.tracks[0];
            if (!target) return;
            const clipId = createId('clip');
            commitState((prev) => ({
              ...prev,
              clips: [
                ...prev.clips,
                {
                  id: clipId,
                  trackId: target.id,
                  name: item.name,
                  assetId: item.assetId,
                  startSec: Number(currentTimeSec.toFixed(2)),
                  durationSec: item.durationSec,
                  trimOffsetSec: 0,
                  sourceDurationSec: item.durationSec,
                  fadeInSec: 0.02,
                  fadeOutSec: 0.08,
                  gainDb: 0,
                  pitchSemitones: 0,
                  playbackRate: 1,
                  reversed: false,
                  color: target.color,
                  peaks: item.peaks,
                },
              ],
            }));
            setSelectedClipId(clipId);
            showToast(`Added "${item.name}" to ${target.name}.`);
          }}
          onAddTrack={handleAddTrack}
          onApplyPresetToSelected={(preset) => {
            const target = selectedTrack ?? state.tracks[0];
            if (!target) return;
            handleApplyFxPreset(target.id, preset);
          }}
          onChangeLoudnessTarget={(t) => {
            setLoudnessTarget(t);
            showToast(`Mastering target set to ${t} LUFS.`);
          }}
          onSelectCoverArtPhoto={handleSelectCoverArtPhoto}
          onOpenCoverArtDrawer={() => setCoverArtPickerOpen(true)}
          onGenerateAiPrompt={(prompt) => void handleAiQuickPrompt(prompt)}
          onOpenExportModal={() => setExportOpen(true)}
          onSendToCut={() => void handleSendToCut()}
          onSaveToDrive={() => void handleSaveToDrive()}
        />

        {/* Center Multi-Track Waveform Stage (+ optional collapsible Synth/Drums/Mic Drawer) */}
        <div className="gw-audio-stage-col">
          <AudioWaveformStage
            tracks={state.tracks}
            clips={state.clips}
            bpm={state.bpm}
            musicalKey={state.musicalKey}
            isPlaying={isPlaying}
            currentTimeSec={currentTimeSec}
            totalDurationSec={totalDurationSec}
            loopEnabled={state.loopEnabled}
            snapEnabled={state.snapEnabled}
            selectedTrackId={selectedTrack?.id ?? null}
            selectedClipId={selectedClipId}
            masterLevel={masterLevel}
            dockOpen={dockOpen}
            onTogglePlay={() => void handleTogglePlay()}
            onSeek={handleSeek}
            onSelectTrack={(id) => setSelectedTrackId(id)}
            onSelectClip={(clipId, trackId) => {
              setSelectedClipId(clipId);
              if (trackId) setSelectedTrackId(trackId);
            }}
            onToggleSnap={() =>
              commitState((p) => ({ ...p, snapEnabled: !p.snapEnabled }), false)
            }
            onToggleLoop={() =>
              commitState((p) => ({ ...p, loopEnabled: !p.loopEnabled }), false)
            }
            onToggleDock={() => setDockOpen((o) => !o)}
            onAddTrack={handleAddTrack}
            onDeleteTrack={handleDeleteTrack}
            onUpdateTrack={handleUpdateTrack}
            onUpdateClip={handleUpdateClip}
            onSplitClipAtPlayhead={handleSplitSelectedClip}
            onDropSoundOnTrack={(tid, sid, sec) => void handleDropSoundOnTrack(tid, sid, sec)}
            onDropFilesOnTrack={(tid, files, sec) => void ingestAudioFiles(files, tid, sec)}
          />

          <BottomInstrumentDock
            open={dockOpen}
            activeTab={dockTab}
            onTabChange={setDockTab}
            onClose={() => setDockOpen(false)}
            bpm={state.bpm}
            synthPreset={synthPreset}
            onSynthPresetChange={setSynthPreset}
            onPlaySynthNote={(midi, preset) => getEngine().playLiveSynthNote(preset, midi)}
            onBounceSynthPhrase={(preset, notes) => void handleBounceSynthPhrase(preset, notes)}
            drumPattern={state.drumPattern}
            activeDrumStep={activeDrumStep}
            onUpdateDrumPattern={handleUpdateDrumPattern}
            onAuditionDrum={(lane: DrumLaneId) => getEngine().playLiveDrumHit(lane)}
            onBounceDrumPattern={() => void handleBounceDrumPattern()}
            armedTrackName={armedTrack?.name ?? 'Vocals / Dialogue'}
            onRecordingComplete={(blob, name) => void handleMicRecordingComplete(blob, name)}
            onRecordingStateChange={setIsRecording}
          />
        </div>

        {/* Right "SOUNDCRAFT PRO ENGINE" Panel */}
        <SoundCraftProEnginePanel
          selectedTrack={selectedTrack}
          dspStatus={dspStatus}
          masterVolumeDb={state.masterVolumeDb}
          masterLevel={masterLevel}
          loudnessTarget={loudnessTarget}
          onChangeLoudnessTarget={(t) => {
            setLoudnessTarget(t);
            showToast(`Mastering target set to ${t} LUFS.`);
          }}
          onMasterVolumeChange={(masterVolumeDb) =>
            commitState((p) => ({ ...p, masterVolumeDb }), false)
          }
          onUpdateTrackFx={handleUpdateTrackFx}
          onApplyFxPreset={handleApplyFxPreset}
        />
      </div>

      {/* 3. Slim Bottom Status Bar (Identical layout to /cut) */}
      <StudioStatusBar
        idPrefix="audio"
        engineLabel="SoundCraft"
        wasmConnected={
          dspStatus.mode === 'wasm-worklet' ||
          dspStatus.wasmBytes > 0 ||
          proEngineStatus === 'ready'
        }
        wasmLoading={
          (dspStatus.mode === 'loading' && dspStatus.wasmBytes === 0) ||
          proEngineStatus === 'loading'
        }
        crossOriginIsolated={isolated}
        r2SyncLabel="R2 Sync Active"
        metricsText={`48kHz Stereo · ${loudnessTarget} LUFS`}
        driveLabel="R2 Drive Ready"
      />

      {/* Lazy-Loaded Export & Handoff Modal */}
      {exportOpen && (
        <Suspense fallback={null}>
          <AudioExportModal
            open={exportOpen}
            onClose={() => setExportOpen(false)}
            projectName={projectName}
            state={state}
            onSendToCut={handleSendToCut}
            onDesignCoverArt={handleDesignCoverArt}
            onSaveToDrive={handleSaveToDrive}
          />
        </Suspense>
      )}

      {/* Cover Art Stock Photo Picker Drawer */}
      <LazyStockPhotoPicker
        variant="drawer"
        open={coverArtPickerOpen}
        onClose={() => setCoverArtPickerOpen(false)}
        onSelectPhoto={handleSelectCoverArtPhoto}
        title="Track & Episode Cover Art"
        subtitle="Pick or replace cover artwork for this track or episode"
      />

      {toast && (
        <div className="as-toast" role="status" aria-live="polite">
          {toast}
        </div>
      )}
    </div>
  );
}

