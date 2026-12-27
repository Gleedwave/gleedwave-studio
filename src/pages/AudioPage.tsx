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
  listRecentProjects,
  subscribeRecentProjects,
  useStudioProject,
  type StudioProjectSummary,
} from '../utils/projectStore';
import type { StudioHandoffState } from '../utils/studioRouter';
import {
  requestAiAutoLyricSync,
  requestAiSectionAction,
  requestAiSongGeneration,
  requestAiTrackTransform,
  type AiActionResult,
} from '../audio/aiAudioAdapter';
import {
  decodeBlobToAudioBuffer,
  extractWaveformPeaks,
  loadAudioAsset,
  saveAudioAsset,
} from '../audio/audioAssetStore';
import { useAudioEntitlements } from '../audio/audioEntitlements';
import { lyricsToPlainText, serializeLyricsToSrt } from '../audio/lyricsUtils';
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
  SECTION_COLORS,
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
  type LeftRailTab,
  type LibraryTrackItem,
  type LyricLine,
  type SectionBlock,
  type SectionType,
  type StyleConsistencyPreset,
  type SynthPresetId,
  type TrackFxConfig,
  type TrackKind,
} from '../audio/types';
import { AudioDawEngine, getProjectEndSeconds } from '../audio/webAudioEngine';
import { BottomInstrumentDock } from '../audio/components/BottomInstrumentDock';
import { CreateOverviewView } from '../audio/components/CreateOverviewView';
import { LeftComposerRail } from '../audio/components/LeftComposerRail';
import { LyricsSyncView } from '../audio/components/LyricsSyncView';
import { RightInspectorRail } from '../audio/components/RightInspectorRail';
import { TimelineWorkspace } from '../audio/components/TimelineWorkspace';
import { TopHeaderBar } from '../audio/components/TopHeaderBar';
import { TransportBar } from '../audio/components/TransportBar';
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
  const { entitlements, setTierPreview } = useAudioEntitlements();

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

  // UI Selection & Dock State
  const [leftTab, setLeftTab] = useState<LeftRailTab>('library');
  const [selectedTrackId, setSelectedTrackId] = useState<string | null>('trk-chords');
  const [selectedClipId, setSelectedClipId] = useState<string | null>('clip-starter-chords');
  const [selectedSectionId, setSelectedSectionId] = useState<string | null>('sec-intro');
  const [dockOpen, setDockOpen] = useState(true);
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
  const [lastAiResult, setLastAiResult] = useState<AiActionResult | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const [dspPreset, setDspPreset] = useState('Studio Warm');
  const [dspActive, setDspActive] = useState({ filter: true, delay: true, reverb: true, adsr: true, limiter: true });

  const [savedAudioProjects, setSavedAudioProjects] = useState<StudioProjectSummary[]>(() =>
    listRecentProjects().filter((p) => p.toolId === 'audio'),
  );

  useEffect(() => {
    return subscribeRecentProjects(() => {
      setSavedAudioProjects(listRecentProjects().filter((p) => p.toolId === 'audio'));
    });
  }, []);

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
        setLastAiResult(res);
        showToast(res.message);
        return res;
      } finally {
        setAiBusy(false);
      }
    },
    [entitlements, showToast],
  );

  const handleAiSectionAction = useCallback(
    async (section: SectionBlock, action: 'replace' | 'extend') => {
      setLeftTab('ai');
      setAiBusy(true);
      try {
        const res = await requestAiSectionAction(entitlements, {
          action,
          sectionId: section.id,
          sectionLabel: section.label,
          startSec: section.startSec,
          endSec: section.endSec,
          prompt: `${action} ${section.label} matching ${stateRef.current.bpm} BPM ${stateRef.current.musicalKey}`,
          bpm: stateRef.current.bpm,
          musicalKey: stateRef.current.musicalKey,
        });
        setLastAiResult(res);
        showToast(res.message);
      } finally {
        setAiBusy(false);
      }
    },
    [entitlements, showToast],
  );

  const handleAiTrackTransform = useCallback(
    async (
      action: 'split-stems' | 'add-vocals' | 'add-instrumental' | 'audio-to-cover',
    ) => {
      const trk =
        stateRef.current.tracks.find((t) => t.id === selectedTrackId) ??
        stateRef.current.tracks[0];
      if (!trk) return;
      setLeftTab('ai');
      setAiBusy(true);
      try {
        const res = await requestAiTrackTransform(entitlements, {
          action,
          trackId: trk.id,
          trackName: trk.name,
          clipId: selectedClipId ?? undefined,
          stems: action === 'split-stems' ? ['vocals', 'drums', 'bass', 'other'] : undefined,
        });
        setLastAiResult(res);
        showToast(res.message);
      } finally {
        setAiBusy(false);
      }
    },
    [entitlements, selectedTrackId, selectedClipId, showToast],
  );

  const handleAiAutoLyricSync = useCallback(async () => {
    setLeftTab('ai');
    setAiBusy(true);
    try {
      const res = await requestAiAutoLyricSync(entitlements, {
        trackName: projectName,
        lyricsText: lyricsToPlainText(stateRef.current.lyrics),
        durationSec: getProjectEndSeconds(stateRef.current),
      });
      setLastAiResult(res);
      showToast(res.message);
    } finally {
      setAiBusy(false);
    }
  }, [entitlements, projectName, showToast]);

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

  const handleSendLibraryItemToCut = useCallback(
    async (item: LibraryTrackItem) => {
      setHandoffBusy(true);
      try {
        const stored = await loadAudioAsset(item.assetId);
        let blob = stored?.blob;
        if (!blob && item.assetId.startsWith('proc-')) {
          const rendered = await ensureProceduralSoundAsset(item.assetId, item.bpm);
          blob = rendered.blob;
        }
        if (!blob) {
          showToast('Audio asset buffer not found locally.');
          return;
        }
        const id = await createStudioHandoff({
          sourceTool: 'audio',
          targetTool: 'cut',
          mode: 'media',
          name: `${item.name}.wav`,
          blob,
        });
        navigate(`/cut?handoff=${encodeURIComponent(id)}`);
      } finally {
        setHandoffBusy(false);
      }
    },
    [navigate, showToast],
  );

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

  // Starter Templates from Create View
  const handleStartTemplate = useCallback(
    (templateId: 'lofi-beat' | 'vocal-session' | 'synthwave-jam') => {
      if (templateId === 'lofi-beat') {
        const fresh = createDefaultAudioProjectState();
        commitState(() => ({ ...fresh, activeView: 'timeline' }));
        setSelectedTrackId('trk-chords');
        setSelectedClipId('clip-starter-chords');
        setDockOpen(true);
        setDockTab('synth');
        showToast('Loaded Lo-Fi Beat & Rhodes starter session.');
      } else if (templateId === 'vocal-session') {
        commitState((prev) => ({
          ...prev,
          activeView: 'timeline',
          bpm: 96,
          tracks: prev.tracks.map((t) => ({
            ...t,
            recordArmed: t.kind === 'vocal',
          })),
        }));
        setDockOpen(true);
        setDockTab('mic');
        showToast('Vocal & Podcast rig ready — mic recorder armed.');
      } else {
        commitState((prev) => ({
          ...prev,
          activeView: 'timeline',
          bpm: 124,
          musicalKey: 'A Minor',
          clips: [
            {
              id: createId('clip'),
              trackId: prev.tracks[0]?.id ?? 'trk-drums',
              name: 'Deep House 4-on-Floor',
              assetId: 'proc-drum-house',
              startSec: 0,
              durationSec: 8,
              trimOffsetSec: 0,
              sourceDurationSec: 8,
              fadeInSec: 0.02,
              fadeOutSec: 0.08,
              gainDb: 0,
              pitchSemitones: 0,
              playbackRate: 1,
              reversed: false,
              color: '#f97316',
              peaks: [0.95, 0.4, 0.65, 0.3, 0.95, 0.45, 0.7, 0.35, 0.95, 0.4, 0.65, 0.3, 0.95, 0.45, 0.7, 0.35],
            },
            {
              id: createId('clip'),
              trackId: prev.tracks[1]?.id ?? 'trk-chords',
              name: 'Analog Synthwave Pad',
              assetId: 'proc-chord-pad',
              startSec: 0,
              durationSec: 16,
              trimOffsetSec: 0,
              sourceDurationSec: 16,
              fadeInSec: 0.4,
              fadeOutSec: 0.6,
              gainDb: -1,
              pitchSemitones: 0,
              playbackRate: 1,
              reversed: false,
              color: '#6366f1',
              peaks: [0.5, 0.72, 0.8, 0.78, 0.68, 0.74, 0.82, 0.75, 0.6, 0.76, 0.84, 0.7, 0.62, 0.74, 0.68, 0.45],
            },
          ],
        }));
        setDockOpen(true);
        setDockTab('synth');
        setSynthPreset('saw-lead');
        showToast('Loaded Synthwave Neon Jam at 124 BPM.');
      }
    },
    [commitState, showToast],
  );

  // Track, Clip, Section Mutators
  const selectedTrack =
    state.tracks.find((t) => t.id === selectedTrackId) ?? state.tracks[0] ?? null;
  const selectedClip = state.clips.find((c) => c.id === selectedClipId) ?? null;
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

  const handleAddSection = useCallback(
    (type: SectionType) => {
      const lastEnd = stateRef.current.sections.reduce(
        (max, s) => Math.max(max, s.endSec),
        0,
      );
      const id = createId('sec');
      const label = type.charAt(0).toUpperCase() + type.slice(1).replace('-', ' ');
      commitState((prev) => ({
        ...prev,
        sections: [
          ...prev.sections,
          {
            id,
            type,
            label,
            startSec: lastEnd,
            endSec: lastEnd + 6,
            color: SECTION_COLORS[type],
          },
        ],
      }));
      setSelectedSectionId(id);
    },
    [commitState],
  );

  const handleDuplicateSection = useCallback(
    (sectionId: string) => {
      const sec = stateRef.current.sections.find((s) => s.id === sectionId);
      if (!sec) return;
      const dur = Math.max(2, sec.endSec - sec.startSec);
      const lastEnd = stateRef.current.sections.reduce((m, s) => Math.max(m, s.endSec), 0);
      const nextId = createId('sec');
      commitState((prev) => ({
        ...prev,
        sections: [
          ...prev.sections,
          {
            ...sec,
            id: nextId,
            label: `${sec.label} (Copy)`,
            startSec: lastEnd,
            endSec: lastEnd + dur,
          },
        ],
      }));
      setSelectedSectionId(nextId);
    },
    [commitState],
  );

  const handleMoveSection = useCallback(
    (sectionId: string, dir: -1 | 1) => {
      commitState((prev) => {
        const idx = prev.sections.findIndex((s) => s.id === sectionId);
        const swapIdx = idx + dir;
        if (idx < 0 || swapIdx < 0 || swapIdx >= prev.sections.length) return prev;
        const copy = [...prev.sections];
        const tmp = copy[idx];
        copy[idx] = copy[swapIdx];
        copy[swapIdx] = tmp;
        // Re-pack start/end contiguously
        let cursor = 0;
        const packed = copy.map((s) => {
          const dur = Math.max(2, s.endSec - s.startSec);
          const next = { ...s, startSec: cursor, endSec: cursor + dur };
          cursor += dur;
          return next;
        });
        return { ...prev, sections: packed };
      });
    },
    [commitState],
  );

  const handleResizeSection = useCallback(
    (sectionId: string, deltaSec: number) => {
      commitState((prev) => ({
        ...prev,
        sections: prev.sections.map((s) =>
          s.id === sectionId
            ? { ...s, endSec: Math.max(s.startSec + 2, s.endSec + deltaSec) }
            : s,
        ),
      }));
    },
    [commitState],
  );

  const handleDeleteSection = useCallback(
    (sectionId: string) => {
      commitState((prev) => ({
        ...prev,
        sections: prev.sections.filter((s) => s.id !== sectionId),
      }));
    },
    [commitState],
  );

  const handleLoopSection = useCallback(
    (section: SectionBlock) => {
      commitState((prev) => ({
        ...prev,
        loopEnabled: true,
        loopStartSec: section.startSec,
        loopEndSec: section.endSec,
      }));
      handleSeek(section.startSec);
      showToast(`Looping "${section.label}" (${section.startSec}s–${section.endSec}s).`);
    },
    [commitState, handleSeek, showToast],
  );

  const handleUpdateDrumPattern = useCallback(
    (next: DrumPattern) => {
      commitState((prev) => ({ ...prev, drumPattern: next }), false);
    },
    [commitState],
  );

  const handleUpdateLyrics = useCallback(
    (next: LyricLine[]) => {
      commitState((prev) => ({ ...prev, lyrics: next }), false);
    },
    [commitState],
  );

  const handleDownloadLyrics = useCallback(
    async (format: 'lrc' | 'srt' | 'vtt') => {
      const { downloadLyricsFormat } = await import('../audio/audioExporter');
      downloadLyricsFormat(stateRef.current, projectName, format);
      showToast(`Exported synced lyrics (.${format.toUpperCase()}).`);
    },
    [projectName, showToast],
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

  return (
    <div
      className="as-shell"
      data-audio-tier={entitlements.tier}
      data-dsp-engine="native-web-audio"
    >
      {/* 1. Top Studio Header & DAW Transport Bar */}
      <TopHeaderBar
        projectName={projectName}
        onProjectNameChange={setProjectName}
        saveStatus={saveStatus}
        isPlaying={isPlaying}
        isRecording={isRecording}
        loopEnabled={state.loopEnabled}
        onTogglePlay={() => void handleTogglePlay()}
        onStop={() => {
          engineRef.current?.stop();
          setIsPlaying(false);
        }}
        onSkipStart={handleSkipStart}
        onToggleLoop={() =>
          commitState((p) => ({ ...p, loopEnabled: !p.loopEnabled }), false)
        }
        onToggleRecord={() => {
          setDockOpen(true);
          setDockTab('mic');
        }}
        bpm={state.bpm}
        onBpmChange={(bpm) => commitState((p) => ({ ...p, bpm }), false)}
        musicalKey={state.musicalKey}
        onKeyChange={(musicalKey) => commitState((p) => ({ ...p, musicalKey }), false)}
        timeSignature={state.timeSignature}
        onTimeSignatureChange={(timeSignature) =>
          commitState((p) => ({ ...p, timeSignature }), false)
        }
        metronomeEnabled={state.metronomeEnabled}
        onToggleMetronome={() =>
          commitState((p) => ({ ...p, metronomeEnabled: !p.metronomeEnabled }), false)
        }
        activeView={state.activeView}
        onChangeView={(activeView) => commitState((p) => ({ ...p, activeView }), false)}
        canUndo={undoStack.length > 0}
        canRedo={redoStack.length > 0}
        onUndo={handleUndo}
        onRedo={handleRedo}
        entitlements={entitlements}
        onSetTierPreview={(tier) => {
          setTierPreview(tier);
          setLastAiResult(null);
          showToast(
            tier === 'free'
              ? 'Switched to Free Studio ($0 Client-Side DAW).'
              : 'Switched to Paid Preview (Pro AI Unlocked).',
          );
        }}
        onOpenExport={() => setExportOpen(true)}
        onSendToCut={() => void handleSendToCut()}
        onDesignCoverArt={() => void handleDesignCoverArt()}
        onSaveToDrive={() => void handleSaveToDrive()}
        handoffBusy={handoffBusy}
        coverArtUrl={coverArt?.dataUrl ?? null}
        coverArtTitle={coverArt?.title ?? null}
        onOpenCoverArtPicker={() => setCoverArtPickerOpen(true)}
      />

      {/* 2. Main 3-Column Native Web Audio DAW Workspace */}
      <div className="as-main-grid">
        {/* Left Panel — Composer & Library Rail */}
        <LeftComposerRail
          activeTab={leftTab}
          onTabChange={setLeftTab}
          entitlements={entitlements}
          onUnlockPreviewPaid={() => {
            setTierPreview('pro');
            showToast('Pro AI preview enabled — all AI Composer controls unlocked.');
          }}
          onStartFreeStudio={() => {
            commitState((p) => ({ ...p, activeView: 'timeline' }), false);
            setLeftTab('library');
            setDockOpen(true);
            setDockTab('synth');
            showToast('Welcome to Free Studio — play keys A–K or drag loops onto tracks!');
          }}
          bpm={state.bpm}
          musicalKey={state.musicalKey}
          libraryItems={state.libraryItems}
          savedAudioProjects={savedAudioProjects}
          customStylePresets={state.customStylePresets}
          onSaveStylePreset={(preset) => {
            commitState((p) => ({
              ...p,
              customStylePresets: [...p.customStylePresets, preset],
            }));
            showToast(`Saved style chip "${preset.label}".`);
          }}
          onUploadFiles={(files) => void ingestAudioFiles(files)}
          onAuditionSound={(assetId) => void getEngine().auditionAsset(assetId, state.bpm)}
          onAddProceduralToTimeline={(sound) => void handleAddProceduralSound(sound)}
          onAddLibraryItemToTimeline={(item) => {
            const target = selectedTrack ?? state.tracks[0];
            if (!target) return;
            const clipId = createId('clip');
            commitState((prev) => ({
              ...prev,
              activeView: 'timeline',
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
          onToggleStarItem={(itemId) =>
            commitState(
              (prev) => ({
                ...prev,
                libraryItems: prev.libraryItems.map((i) =>
                  i.id === itemId ? { ...i, starred: !i.starred } : i,
                ),
              }),
              false,
            )
          }
          onSendLibraryItemToCut={(item) => void handleSendLibraryItemToCut(item)}
          onOpenProject={(projId) => navigate(`/audio?project=${encodeURIComponent(projId)}`)}
          onGenerateAiSong={handleAiSongGenerate}
          lastAiResult={lastAiResult}
          aiBusy={aiBusy}
        />

        {/* Center Workspace — View Switcher Target + Collapsible Instrument Dock */}
        <div className="as-center-column">
          {state.activeView === 'create' && (
            <CreateOverviewView
              entitlements={entitlements}
              onStartTemplate={handleStartTemplate}
              onOpenTimeline={() => commitState((p) => ({ ...p, activeView: 'timeline' }), false)}
              onOpenSynthDock={() => {
                commitState((p) => ({ ...p, activeView: 'timeline' }), false);
                setDockOpen(true);
                setDockTab('synth');
              }}
              onOpenAiComposer={() => setLeftTab('ai')}
              onPreviewPaidTier={() => {
                setTierPreview('pro');
                setLeftTab('ai');
                showToast('Pro AI preview active — inspect AI Composer on the left rail.');
              }}
            />
          )}

          {state.activeView === 'timeline' && (
            <TimelineWorkspace
              tracks={state.tracks}
              clips={state.clips}
              sections={state.sections}
              bpm={state.bpm}
              currentTimeSec={currentTimeSec}
              totalDurationSec={totalDurationSec}
              loopEnabled={state.loopEnabled}
              loopStartSec={state.loopStartSec}
              loopEndSec={state.loopEndSec}
              snapEnabled={state.snapEnabled}
              selectedTrackId={selectedTrack?.id ?? null}
              selectedClipId={selectedClipId}
              selectedSectionId={selectedSectionId}
              entitlements={entitlements}
              onSeek={handleSeek}
              onSelectTrack={(id) => setSelectedTrackId(id)}
              onSelectClip={(clipId, trackId) => {
                setSelectedClipId(clipId);
                if (trackId) setSelectedTrackId(trackId);
              }}
              onSelectSection={setSelectedSectionId}
              onToggleSnap={() =>
                commitState((p) => ({ ...p, snapEnabled: !p.snapEnabled }), false)
              }
              onToggleLoop={() =>
                commitState((p) => ({ ...p, loopEnabled: !p.loopEnabled }), false)
              }
              onAddTrack={handleAddTrack}
              onDeleteTrack={handleDeleteTrack}
              onUpdateTrack={handleUpdateTrack}
              onUpdateClip={handleUpdateClip}
              onSplitClipAtPlayhead={handleSplitSelectedClip}
              onDropSoundOnTrack={(tid, sid, sec) => void handleDropSoundOnTrack(tid, sid, sec)}
              onDropFilesOnTrack={(tid, files, sec) => void ingestAudioFiles(files, tid, sec)}
              onLoopSection={handleLoopSection}
              onDuplicateSection={handleDuplicateSection}
              onMoveSection={handleMoveSection}
              onResizeSection={handleResizeSection}
              onDeleteSection={handleDeleteSection}
              onAddSection={handleAddSection}
              onAiSectionAction={(sec, act) => void handleAiSectionAction(sec, act)}
            />
          )}

          {state.activeView === 'lyrics' && (
            <LyricsSyncView
              lyrics={state.lyrics}
              currentTimeSec={currentTimeSec}
              isPlaying={isPlaying}
              entitlements={entitlements}
              aiBusy={aiBusy}
              onUpdateLyrics={handleUpdateLyrics}
              onTogglePlay={() => void handleTogglePlay()}
              onSeek={handleSeek}
              onDownloadFormat={(fmt) => void handleDownloadLyrics(fmt)}
              onSendToCut={() => void handleSendToCut()}
              onAiAutoSync={() => void handleAiAutoLyricSync()}
            />
          )}

          {/* Collapsible Bottom Piano Roll / 16-Step Drum Machine / Mic Recorder */}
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
            armedTrackName={armedTrack?.name ?? 'Lead / Vocal'}
            onRecordingComplete={(blob, name) => void handleMicRecordingComplete(blob, name)}
            onRecordingStateChange={setIsRecording}
          />
        </div>

        {/* Right Panel — Inspector & FX Rack */}
        <RightInspectorRail
          selectedTrack={selectedTrack}
          selectedClip={selectedClip}
          entitlements={entitlements}
          aiBusy={aiBusy}
          onUpdateTrack={handleUpdateTrack}
          onUpdateTrackFx={handleUpdateTrackFx}
          onApplyFxPreset={handleApplyFxPreset}
          onUpdateClip={handleUpdateClip}
          onSplitSelectedClip={handleSplitSelectedClip}
          onDuplicateSelectedClip={() => {
            if (!selectedClip) return;
            const dupId = createId('clip');
            commitState((prev) => ({
              ...prev,
              clips: [
                ...prev.clips,
                {
                  ...selectedClip,
                  id: dupId,
                  name: `${selectedClip.name} (Copy)`,
                  startSec: Number((selectedClip.startSec + selectedClip.durationSec).toFixed(2)),
                },
              ],
            }));
            setSelectedClipId(dupId);
          }}
          onDeleteSelectedClip={() => {
            if (!selectedClip) return;
            commitState((prev) => ({
              ...prev,
              clips: prev.clips.filter((c) => c.id !== selectedClip.id),
            }));
            setSelectedClipId(null);
          }}
          onAiTransform={(act) => void handleAiTrackTransform(act)}
          onAiReplaceActiveSection={() => {
            const sec =
              state.sections.find((s) => s.id === selectedSectionId) ?? state.sections[0];
            if (sec) void handleAiSectionAction(sec, 'replace');
          }}
          onAiExtendTrack={() => {
            const sec =
              state.sections.find((s) => s.id === selectedSectionId) ??
              state.sections[state.sections.length - 1];
            if (sec) void handleAiSectionAction(sec, 'extend');
          }}
        />
      </div>

      {/* 2b. Compact Bottom DSP / Effect Rack */}
      <section className="audio-v2-dsp-rack" aria-label="DSP Effect Rack">
        <div className="audio-v2-dsp-card">
          <div className="audio-v2-dsp-head">
            <button
              type="button"
              className={`audio-v2-dsp-dot ${dspActive.filter ? 'on' : ''}`}
              onClick={() => setDspActive((p) => ({ ...p, filter: !p.filter }))}
              aria-label="Toggle Filter DSP"
            />
            <strong>FILTER</strong>
            <select
              className="audio-v2-dsp-select"
              value={dspPreset}
              onChange={(e) => setDspPreset(e.target.value)}
              aria-label="DSP Style Preset"
            >
              <option value="Studio Warm">Studio Warm</option>
              <option value="Analog Tape">Analog Tape</option>
              <option value="Airy Vocal">Airy Vocal</option>
              <option value="Lo-Fi Vinyl">Lo-Fi Vinyl</option>
            </select>
          </div>
          <div className="audio-v2-knob-row">
            <label className="audio-v2-knob">
              <span>FREQ</span>
              <input
                type="range"
                min={-12}
                max={12}
                value={selectedTrack?.fx.eqHighDb ?? 0}
                onChange={(e) =>
                  selectedTrack && handleUpdateTrackFx(selectedTrack.id, { eqHighDb: Number(e.target.value) })
                }
              />
            </label>
            <label className="audio-v2-knob">
              <span>RES</span>
              <input
                type="range"
                min={-12}
                max={12}
                value={selectedTrack?.fx.eqMidDb ?? 0}
                onChange={(e) =>
                  selectedTrack && handleUpdateTrackFx(selectedTrack.id, { eqMidDb: Number(e.target.value) })
                }
              />
            </label>
          </div>
        </div>

        <div className="audio-v2-dsp-card">
          <div className="audio-v2-dsp-head">
            <button
              type="button"
              className={`audio-v2-dsp-dot ${dspActive.delay ? 'on' : ''}`}
              onClick={() => setDspActive((p) => ({ ...p, delay: !p.delay }))}
              aria-label="Toggle Delay & Reverb DSP"
            />
            <strong>SPACE</strong>
            <span className="audio-v2-dsp-tag">Stereo</span>
          </div>
          <div className="audio-v2-knob-row">
            <label className="audio-v2-knob">
              <span>DELAY</span>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round((selectedTrack?.fx.delayMix ?? 0.15) * 100)}
                onChange={(e) =>
                  selectedTrack && handleUpdateTrackFx(selectedTrack.id, { delayMix: Number(e.target.value) / 100 })
                }
              />
            </label>
            <label className="audio-v2-knob">
              <span>REVERB</span>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round((selectedTrack?.fx.reverbMix ?? 0.2) * 100)}
                onChange={(e) =>
                  selectedTrack && handleUpdateTrackFx(selectedTrack.id, { reverbMix: Number(e.target.value) / 100 })
                }
              />
            </label>
          </div>
        </div>

        <div className="audio-v2-dsp-card">
          <div className="audio-v2-dsp-head">
            <button
              type="button"
              className={`audio-v2-dsp-dot ${dspActive.adsr ? 'on' : ''}`}
              onClick={() => setDspActive((p) => ({ ...p, adsr: !p.adsr }))}
              aria-label="Toggle Dynamics & Limiter"
            />
            <strong>DYNAMICS</strong>
            <span className="audio-v2-dsp-tag">-14 LUFS</span>
          </div>
          <div className="audio-v2-knob-row">
            <label className="audio-v2-knob">
              <span>ADSR</span>
              <input
                type="range"
                min={0}
                max={100}
                value={Math.round((selectedTrack?.fx.saturation ?? 0.1) * 100)}
                onChange={(e) =>
                  selectedTrack && handleUpdateTrackFx(selectedTrack.id, { saturation: Number(e.target.value) / 100 })
                }
              />
            </label>
            <label className="audio-v2-knob">
              <span>LIMITER</span>
              <input
                type="range"
                min={-36}
                max={0}
                value={Math.round(selectedTrack?.fx.compThreshold ?? -16)}
                onChange={(e) =>
                  selectedTrack &&
                  handleUpdateTrackFx(selectedTrack.id, { compThreshold: Number(e.target.value) })
                }
              />
            </label>
          </div>
        </div>
      </section>

      {/* 3. Bottom Transport & Live Play Dock */}
      <TransportBar
        isPlaying={isPlaying}
        isRecording={isRecording}
        currentTimeSec={currentTimeSec}
        totalDurationSec={totalDurationSec}
        bpm={state.bpm}
        loopEnabled={state.loopEnabled}
        metronomeEnabled={state.metronomeEnabled}
        masterVolumeDb={state.masterVolumeDb}
        dockOpen={dockOpen}
        getMasterLevel={() => engineRef.current?.getMasterLevel() ?? 0}
        onSkipStart={handleSkipStart}
        onTogglePlay={() => void handleTogglePlay()}
        onToggleRecord={() => {
          setDockOpen(true);
          setDockTab('mic');
        }}
        onToggleLoop={() =>
          commitState((p) => ({ ...p, loopEnabled: !p.loopEnabled }), false)
        }
        onToggleMetronome={() =>
          commitState((p) => ({ ...p, metronomeEnabled: !p.metronomeEnabled }), false)
        }
        onMasterVolumeChange={(masterVolumeDb) =>
          commitState((p) => ({ ...p, masterVolumeDb }), false)
        }
        onToggleDock={() => setDockOpen((o) => !o)}
      />

      <footer
        id="audio-slim-status-bar"
        aria-label="Audio Studio status bar"
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 12,
          height: 24,
          padding: '0 12px',
          fontSize: '0.67rem',
          borderTop: '1px solid rgba(148,163,184,0.16)',
          background: 'var(--bg-surface, #141519)',
          color: 'var(--text-muted, #94a3b8)',
          flexShrink: 0,
        }}
      >
        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
          <strong style={{ color: '#22c55e' }}>Gleedwave Audio · Web Audio DAW</strong>
          <span>·</span>
          <span>Multi-Track Waveform Mixer · -14 LUFS Master</span>
        </span>
        <span className="mono" style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
          <span>{state.bpm.toFixed(2)} BPM · {state.musicalKey}</span>
          <span>{typeof window !== 'undefined' && window.crossOriginIsolated ? 'COOP/COEP Isolated' : 'Standard'}</span>
          <span>44.1 kHz Stereo</span>
        </span>
      </footer>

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

      {/* Cover Art Stock Photo Picker */}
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
