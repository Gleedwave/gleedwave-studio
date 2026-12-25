import {
  useEffect,
  useRef,
  useState,
  useCallback,
  type ChangeEvent,
} from 'react';
import { useNavigate } from 'react-router-dom';
import WaveSurfer from 'wavesurfer.js';
import RegionsPlugin, {
  type Region,
} from 'wavesurfer.js/dist/plugins/regions.esm.js';
import {
  Play,
  Pause,
  Upload,
  Scissors,
  Volume2,
  Repeat,
  Sparkles,
  RotateCcw,
  Mic,
  Square,
  RefreshCw,
  Send,
  SlidersHorizontal,
  ShieldCheck,
  Loader2,
} from 'lucide-react';
import { EditorToolbar } from '../components/EditorToolbar';
import { useStudioProject } from '../utils/projectStore';
import {
  AUDIO_CLEANUP_PRESETS,
  type AudioCleanupPresetId,
  type LiveCleanupChain,
  applyCleanupParams,
  buildCleanupDspChain,
  encodeAudioBufferToWav,
  getAudioCleanupMeta,
  renderCleanedWavBlob,
} from '../lib/audioCleanup';
import { createStudioHandoff } from '../lib/studioHandoff';

interface AudioProjectState {
  trackName: string;
  trimStart: number;
  trimEnd: number;
  volume: number;
  playbackRate: number;
  loopRegion: boolean;
  cleanupPreset: AudioCleanupPresetId;
  noiseGateEnabled: boolean;
  noiseGateThresholdDb: number;
}

const DEFAULT_AUDIO_STATE: AudioProjectState = {
  trackName: 'studio-demo-synth.wav',
  trimStart: 0.4,
  trimEnd: 5.4,
  volume: 0.85,
  playbackRate: 1,
  loopRegion: false,
  cleanupPreset: 'raw',
  noiseGateEnabled: false,
  noiseGateThresholdDb: -42,
};

function normalizeAudioState(raw: unknown): AudioProjectState {
  if (!raw || typeof raw !== 'object') return { ...DEFAULT_AUDIO_STATE };
  const r = raw as Record<string, unknown>;
  const preset: AudioCleanupPresetId =
    r.cleanupPreset === 'voice-podcast' ||
    r.cleanupPreset === 'warm-broadcast' ||
    r.cleanupPreset === 'raw'
      ? r.cleanupPreset
      : 'raw';
  return {
    trackName:
      typeof r.trackName === 'string' && r.trackName
        ? r.trackName
        : DEFAULT_AUDIO_STATE.trackName,
    trimStart:
      typeof r.trimStart === 'number' && Number.isFinite(r.trimStart)
        ? Math.max(0, r.trimStart)
        : DEFAULT_AUDIO_STATE.trimStart,
    trimEnd:
      typeof r.trimEnd === 'number' && Number.isFinite(r.trimEnd)
        ? Math.max(0.2, r.trimEnd)
        : DEFAULT_AUDIO_STATE.trimEnd,
    volume:
      typeof r.volume === 'number' && Number.isFinite(r.volume)
        ? Math.max(0, Math.min(1, r.volume))
        : DEFAULT_AUDIO_STATE.volume,
    playbackRate:
      typeof r.playbackRate === 'number' && Number.isFinite(r.playbackRate)
        ? Math.max(0.5, Math.min(2, r.playbackRate))
        : DEFAULT_AUDIO_STATE.playbackRate,
    loopRegion: typeof r.loopRegion === 'boolean' ? r.loopRegion : false,
    cleanupPreset: preset,
    noiseGateEnabled:
      typeof r.noiseGateEnabled === 'boolean' ? r.noiseGateEnabled : false,
    noiseGateThresholdDb:
      typeof r.noiseGateThresholdDb === 'number' &&
      Number.isFinite(r.noiseGateThresholdDb)
        ? Math.max(-60, Math.min(-10, r.noiseGateThresholdDb))
        : DEFAULT_AUDIO_STATE.noiseGateThresholdDb,
  };
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '00:00.0';
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const tenths = Math.floor((seconds % 1) * 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${tenths}`;
}

function formatRecTimer(seconds: number): string {
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function createDemoAudioBlob(): Blob {
  const sampleRate = 44100;
  const duration = 6;
  const length = sampleRate * duration;
  const offline = new OfflineAudioContext(2, length, sampleRate);
  const buffer = offline.createBuffer(2, length, sampleRate);
  const notes = [261.63, 329.63, 392.0, 523.25, 392.0, 329.63];

  for (let ch = 0; ch < 2; ch += 1) {
    const data = buffer.getChannelData(ch);
    for (let i = 0; i < length; i += 1) {
      const t = i / sampleRate;
      const step = Math.min(notes.length - 1, Math.floor(t));
      const localT = t - step;
      const freq = notes[step];
      const env =
        Math.sin(Math.min(1, localT / 0.06) * (Math.PI / 2)) *
        Math.exp(-localT * 2.4);
      const detune = ch === 0 ? 1 : 1.003;
      const tone =
        0.55 * Math.sin(2 * Math.PI * freq * detune * t) +
        0.22 * Math.sin(2 * Math.PI * freq * 2 * t) +
        0.1 * Math.sin(2 * Math.PI * (freq / 2) * t);
      const pad = 0.08 * Math.sin(2 * Math.PI * 130.81 * t);
      data[i] = (tone * env + pad) * 0.55;
    }
  }

  return encodeAudioBufferToWav(buffer);
}

export default function AudioPage() {
  const navigate = useNavigate();

  const waveformRef = useRef<HTMLDivElement | null>(null);
  const wsRef = useRef<WaveSurfer | null>(null);
  const regionsRef = useRef<ReturnType<typeof RegionsPlugin.create> | null>(null);
  const activeRegionRef = useRef<Region | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);
  const loopRef = useRef(false);

  // Live Web Audio API cleanup DSP refs for playback
  const liveCtxRef = useRef<AudioContext | null>(null);
  const liveChainRef = useRef<LiveCleanupChain | null>(null);
  const liveConnectedElRef = useRef<HTMLMediaElement | null>(null);
  const gateRafRef = useRef<number | null>(null);
  const cleanupRef = useRef({
    preset: 'raw' as AudioCleanupPresetId,
    noiseGateEnabled: false,
    noiseGateThresholdDb: -42,
  });

  // Voice Recorder refs
  const recMeterCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const recStreamRef = useRef<MediaStream | null>(null);
  const recRecorderRef = useRef<MediaRecorder | null>(null);
  const recChunksRef = useRef<Blob[]>([]);
  const recCtxRef = useRef<AudioContext | null>(null);
  const recAnalyserRef = useRef<AnalyserNode | null>(null);
  const recMeterRafRef = useRef<number | null>(null);
  const recTimerRef = useRef<number | null>(null);
  const recHistoryRef = useRef<number[]>(new Array(48).fill(0.06));
  const recDiscardRef = useRef(false);

  const {
    projectName,
    setProjectName,
    data: rawAudioState,
    setData: setAudioState,
    saveStatus,
  } = useStudioProject<AudioProjectState>({
    toolId: 'audio',
    defaultName: 'Podcast Voice Mix',
    initialData: DEFAULT_AUDIO_STATE,
    normalize: normalizeAudioState,
    getSummary: (raw) => {
      const s = normalizeAudioState(raw);
      return `${s.trackName} · ${getAudioCleanupMeta(s.cleanupPreset).label}`;
    },
  });

  const audioState = normalizeAudioState(rawAudioState);

  const [isReady, setIsReady] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [duration, setDuration] = useState(0);
  const [currentTime, setCurrentTime] = useState(0);
  const [statusNote, setStatusNote] = useState(
    'Ready · Record voice or drag trim region & pick a cleanup preset',
  );
  const [processingExport, setProcessingExport] = useState(false);
  const [sendingToCut, setSendingToCut] = useState(false);

  // Voice recorder UI state
  const [recState, setRecState] = useState<'idle' | 'recording' | 'paused'>('idle');
  const [recSeconds, setRecSeconds] = useState(0);
  const [recError, setRecError] = useState<string | null>(null);
  const [hasRecordedTake, setHasRecordedTake] = useState(false);
  const [gateOpenVisual, setGateOpenVisual] = useState(true);

  const {
    trackName,
    trimStart,
    trimEnd,
    volume,
    playbackRate,
    loopRegion,
    cleanupPreset,
    noiseGateEnabled,
    noiseGateThresholdDb,
  } = audioState;

  const patchAudio = useCallback(
    (partial: Partial<AudioProjectState>) => {
      setAudioState((prev) => ({
        ...normalizeAudioState(prev),
        ...partial,
      }));
    },
    [setAudioState],
  );

  useEffect(() => {
    loopRef.current = loopRegion;
  }, [loopRegion]);

  useEffect(() => {
    cleanupRef.current = {
      preset: cleanupPreset,
      noiseGateEnabled,
      noiseGateThresholdDb,
    };
    const chain = liveChainRef.current;
    const ctx = liveCtxRef.current;
    if (chain && ctx) {
      applyCleanupParams(chain, cleanupRef.current, ctx.currentTime);
      if (!noiseGateEnabled) {
        chain.gateGain.gain.setTargetAtTime(1, ctx.currentTime, 0.02);
      }
    }
  }, [cleanupPreset, noiseGateEnabled, noiseGateThresholdDb]);

  // Ensure live Web Audio cleanup chain is attached to WaveSurfer's media element
  const ensureLiveDspWired = useCallback(() => {
    const ws = wsRef.current;
    if (!ws) return;
    const mediaEl = ws.getMediaElement();
    if (!mediaEl) return;

    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;

    if (!liveCtxRef.current) {
      liveCtxRef.current = new AudioCtx();
    }
    const ctx = liveCtxRef.current;
    if (ctx.state === 'suspended') {
      void ctx.resume().catch(() => {});
    }

    if (liveConnectedElRef.current !== mediaEl) {
      try {
        const src = ctx.createMediaElementSource(mediaEl);
        const chain = buildCleanupDspChain(ctx, cleanupRef.current);
        src.connect(chain.input);
        chain.output.connect(ctx.destination);
        liveChainRef.current = chain;
        liveConnectedElRef.current = mediaEl;
      } catch {
        // Fallback safely if media element was already connected
      }
    } else if (liveChainRef.current) {
      applyCleanupParams(liveChainRef.current, cleanupRef.current, ctx.currentTime);
    }
  }, []);

  // Real-time noise gate envelope follower during playback
  useEffect(() => {
    if (!isPlaying) {
      if (gateRafRef.current !== null) {
        cancelAnimationFrame(gateRafRef.current);
        gateRafRef.current = null;
      }
      return;
    }

    const buf = new Float32Array(256);
    const tick = () => {
      const chain = liveChainRef.current;
      const ctx = liveCtxRef.current;
      if (chain && ctx) {
        if (cleanupRef.current.noiseGateEnabled) {
          chain.analyser.getFloatTimeDomainData(buf);
          let sum = 0;
          for (let i = 0; i < buf.length; i += 1) {
            sum += buf[i] * buf[i];
          }
          const rms = Math.sqrt(sum / buf.length);
          const rmsDb = rms > 1e-6 ? 20 * Math.log10(rms) : -100;
          const open = rmsDb >= cleanupRef.current.noiseGateThresholdDb;
          setGateOpenVisual(open);
          chain.gateGain.gain.setTargetAtTime(
            open ? 1 : 0.05,
            ctx.currentTime,
            open ? 0.008 : 0.06,
          );
        } else {
          chain.gateGain.gain.setTargetAtTime(1, ctx.currentTime, 0.02);
        }
      }
      gateRafRef.current = requestAnimationFrame(tick);
    };

    gateRafRef.current = requestAnimationFrame(tick);
    return () => {
      if (gateRafRef.current !== null) {
        cancelAnimationFrame(gateRafRef.current);
        gateRafRef.current = null;
      }
    };
  }, [isPlaying]);

  const loadAudioBlob = useCallback(
    (blob: Blob, label: string, markProject = false) => {
      const ws = wsRef.current;
      if (!ws) return;
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
      const url = URL.createObjectURL(blob);
      objectUrlRef.current = url;
      if (markProject) {
        patchAudio({ trackName: label });
      }
      setIsReady(false);
      setIsPlaying(false);
      setStatusNote(`Decoding ${label}…`);
      void ws.load(url);
    },
    [patchAudio],
  );

  // Stop voice recorder resources cleanly
  const cleanupRecorderResources = useCallback(() => {
    if (recTimerRef.current !== null) {
      window.clearInterval(recTimerRef.current);
      recTimerRef.current = null;
    }
    if (recMeterRafRef.current !== null) {
      cancelAnimationFrame(recMeterRafRef.current);
      recMeterRafRef.current = null;
    }
    if (recStreamRef.current) {
      recStreamRef.current.getTracks().forEach((t) => t.stop());
      recStreamRef.current = null;
    }
    if (recCtxRef.current) {
      void recCtxRef.current.close().catch(() => {});
      recCtxRef.current = null;
    }
    recAnalyserRef.current = null;
  }, []);

  const drawRecorderMeter = useCallback((bars: number[], active: boolean) => {
    const canvas = recMeterCanvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const { width, height } = canvas;
    ctx.clearRect(0, 0, width, height);

    const count = bars.length;
    const gap = 3;
    const barW = Math.max(2, (width - gap * (count - 1)) / count);
    for (let i = 0; i < count; i += 1) {
      const amp = Math.max(0.06, Math.min(1, bars[i]));
      const h = Math.max(3, amp * (height - 6));
      const x = i * (barW + gap);
      const y = (height - h) / 2;
      ctx.fillStyle = active
        ? amp > 0.78
          ? '#ef4444'
          : '#38bdf8'
        : 'rgba(148, 163, 184, 0.35)';
      ctx.beginPath();
      ctx.roundRect(x, y, barW, h, 2);
      ctx.fill();
    }
  }, []);

  useEffect(() => {
    drawRecorderMeter(recHistoryRef.current, false);
  }, [drawRecorderMeter]);

  useEffect(() => {
    const container = waveformRef.current;
    if (!container) return;

    const regions = RegionsPlugin.create();
    regionsRef.current = regions;

    const ws = WaveSurfer.create({
      container,
      waveColor: '#94a3b8',
      progressColor: '#2563eb',
      cursorColor: '#38bdf8',
      cursorWidth: 2,
      barWidth: 3,
      barGap: 2,
      barRadius: 3,
      height: 124,
      normalize: true,
      plugins: [regions],
    });
    wsRef.current = ws;

    ws.on('ready', (dur) => {
      setDuration(dur);
      setIsReady(true);
      setCurrentTime(0);
      regions.clearRegions();
      const start = 0;
      const end = Number(dur.toFixed(2));
      const reg = regions.addRegion({
        start,
        end,
        color: 'rgba(37, 99, 235, 0.16)',
        drag: true,
        resize: true,
      });
      activeRegionRef.current = reg;
      patchAudio({ trimStart: start, trimEnd: end });
      setStatusNote(
        `Loaded (${formatTime(dur)}) · Drag region to trim or pick a cleanup preset`,
      );
    });

    ws.on('timeupdate', (t) => {
      setCurrentTime(t);
      const reg = activeRegionRef.current;
      if (loopRef.current && reg && ws.isPlaying() && t >= reg.end) {
        ws.setTime(reg.start);
      }
    });

    ws.on('play', () => {
      ensureLiveDspWired();
      setIsPlaying(true);
    });
    ws.on('pause', () => setIsPlaying(false));
    ws.on('finish', () => setIsPlaying(false));

    regions.on('region-updated', (reg) => {
      activeRegionRef.current = reg;
      patchAudio({
        trimStart: Number(reg.start.toFixed(2)),
        trimEnd: Number(reg.end.toFixed(2)),
      });
    });

    const demoBlob = createDemoAudioBlob();
    loadAudioBlob(demoBlob, 'studio-demo-synth.wav', false);

    return () => {
      ws.destroy();
      cleanupRecorderResources();
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
      if (liveCtxRef.current) {
        void liveCtxRef.current.close().catch(() => {});
        liveCtxRef.current = null;
      }
      liveChainRef.current = null;
      liveConnectedElRef.current = null;
    };
  }, [loadAudioBlob, patchAudio, ensureLiveDspWired, cleanupRecorderResources]);

  useEffect(() => {
    if (wsRef.current) {
      wsRef.current.setVolume(volume);
    }
  }, [volume]);

  useEffect(() => {
    if (wsRef.current) {
      wsRef.current.setPlaybackRate(playbackRate);
    }
  }, [playbackRate]);

  // Voice Recording controls
  const startVoiceRecording = useCallback(async () => {
    setRecError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setRecError(
        'Microphone recording is unavailable in this browser context. You can still load any local audio file or use Synth Demo.',
      );
      return;
    }

    try {
      wsRef.current?.pause();
      cleanupRecorderResources();
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: false,
        },
        video: false,
      });
      recStreamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        recCtxRef.current = ctx;
        const src = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        recAnalyserRef.current = analyser;
      }

      recChunksRef.current = [];
      recDiscardRef.current = false;
      const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
      const rec = mime
        ? new MediaRecorder(stream, { mimeType: mime })
        : new MediaRecorder(stream);
      recRecorderRef.current = rec;

      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) recChunksRef.current.push(ev.data);
      };

      rec.onstop = () => {
        const discard = recDiscardRef.current;
        const chunks = [...recChunksRef.current];
        const finalType = rec.mimeType || mime || 'audio/webm';
        cleanupRecorderResources();
        setRecState('idle');
        drawRecorderMeter(new Array(48).fill(0.06), false);

        if (discard) {
          setStatusNote('Take discarded — ready to record again.');
          return;
        }
        const blob = new Blob(chunks, { type: finalType });
        if (blob.size === 0) {
          setRecError('Recorded take was empty — try recording for at least 1 second.');
          return;
        }
        const ext = finalType.includes('mp4') ? 'm4a' : 'webm';
        const stamp = new Date().toTimeString().slice(0, 8).replace(/:/g, '');
        const takeName = `voice-take-${stamp}.${ext}`;
        setHasRecordedTake(true);
        loadAudioBlob(blob, takeName, true);
        setStatusNote(`Recorded "${takeName}" · Pick Voice / Podcast cleanup or Send to Cut.`);
      };

      rec.start(200);
      setRecSeconds(0);
      setRecState('recording');
      setStatusNote('Recording voice… click Stop to load take into waveform.');

      recTimerRef.current = window.setInterval(() => {
        setRecSeconds((s) => s + 1);
      }, 1000);

      const dataArr = new Uint8Array(256);
      recHistoryRef.current = new Array(48).fill(0.06);
      const tickMeter = () => {
        const analyser = recAnalyserRef.current;
        if (analyser && recRecorderRef.current?.state === 'recording') {
          analyser.getByteTimeDomainData(dataArr);
          let sum = 0;
          for (let i = 0; i < dataArr.length; i += 1) {
            const v = (dataArr[i] - 128) / 128;
            sum += v * v;
          }
          const rms = Math.min(1, Math.sqrt(sum / dataArr.length) * 3.8);
          recHistoryRef.current = [...recHistoryRef.current.slice(1), rms];
          drawRecorderMeter(recHistoryRef.current, true);
        }
        recMeterRafRef.current = requestAnimationFrame(tickMeter);
      };
      recMeterRafRef.current = requestAnimationFrame(tickMeter);
    } catch (err) {
      cleanupRecorderResources();
      setRecState('idle');
      setRecError(
        err instanceof Error
          ? err.message
          : 'Microphone permission denied.',
      );
    }
  }, [cleanupRecorderResources, drawRecorderMeter, loadAudioBlob]);

  const handlePauseResumeRecording = () => {
    const rec = recRecorderRef.current;
    if (!rec) return;
    if (rec.state === 'recording') {
      rec.pause();
      if (recTimerRef.current !== null) {
        window.clearInterval(recTimerRef.current);
        recTimerRef.current = null;
      }
      setRecState('paused');
      setStatusNote('Voice recording paused.');
    } else if (rec.state === 'paused') {
      rec.resume();
      recTimerRef.current = window.setInterval(() => {
        setRecSeconds((s) => s + 1);
      }, 1000);
      setRecState('recording');
      setStatusNote('Resumed voice recording…');
    }
  };

  const handleStopRecording = () => {
    const rec = recRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      recDiscardRef.current = false;
      rec.stop();
    }
  };

  const handleRetakeRecording = () => {
    const rec = recRecorderRef.current;
    if (rec && rec.state !== 'inactive') {
      recDiscardRef.current = true;
      rec.stop();
    }
    setRecSeconds(0);
    setRecError(null);
    window.setTimeout(() => {
      void startVoiceRecording();
    }, 120);
  };

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (!file) return;
    setHasRecordedTake(false);
    loadAudioBlob(file, file.name, true);
    event.target.value = '';
  };

  const handlePlayPause = () => {
    ensureLiveDspWired();
    wsRef.current?.playPause();
  };

  const handlePlayTrimRegion = () => {
    const ws = wsRef.current;
    const reg = activeRegionRef.current;
    if (!ws || !reg) return;
    ensureLiveDspWired();
    ws.setTime(reg.start);
    void ws.play();
  };

  const handleTrimInput = (which: 'start' | 'end', value: number) => {
    const reg = activeRegionRef.current;
    if (!reg || duration <= 0) return;
    const clamped = Math.max(0, Math.min(duration, value));
    if (which === 'start') {
      const nextStart = Math.min(clamped, Math.max(0, trimEnd - 0.1));
      patchAudio({ trimStart: nextStart });
      reg.setOptions({ start: nextStart, end: trimEnd });
    } else {
      const nextEnd = Math.max(clamped, Math.min(duration, trimStart + 0.1));
      patchAudio({ trimEnd: nextEnd });
      reg.setOptions({ start: trimStart, end: nextEnd });
    }
  };

  const renderProcessedSelectionWav = async (): Promise<Blob | null> => {
    const ws = wsRef.current;
    if (!ws) return null;
    const decoded = ws.getDecodedData();
    if (!decoded) {
      setStatusNote('Audio buffer is not ready yet.');
      return null;
    }
    return renderCleanedWavBlob(decoded, trimStart, trimEnd, {
      preset: cleanupPreset,
      noiseGateEnabled,
      noiseGateThresholdDb,
    });
  };

  const handleExportCleanedWav = async () => {
    setProcessingExport(true);
    try {
      const wavBlob = await renderProcessedSelectionWav();
      if (!wavBlob) return;
      const url = URL.createObjectURL(wavBlob);
      const a = document.createElement('a');
      const slug =
        (projectName.trim() || trackName.replace(/\.[^.]+$/, ''))
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-') || 'gleedwave-audio';
      const suffix = cleanupPreset === 'raw' ? 'trimmed' : cleanupPreset;
      a.href = url;
      a.download = `${slug}-${suffix}.wav`;
      a.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
      setStatusNote(
        `Exported ${formatTime(Math.max(0, trimEnd - trimStart))} ${getAudioCleanupMeta(cleanupPreset).label} WAV locally.`,
      );
    } finally {
      setProcessingExport(false);
    }
  };

  const handleSendToCut = async () => {
    setSendingToCut(true);
    try {
      setStatusNote('Rendering cleaned WAV via OfflineAudioContext for Cut…');
      const wavBlob = await renderProcessedSelectionWav();
      if (!wavBlob) return;
      const baseSlug =
        (projectName.trim() || trackName.replace(/\.[^.]+$/, ''))
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-') || 'cleaned-audio';
      const presetTag = cleanupPreset === 'raw' ? '' : `-${cleanupPreset}`;
      const filename = `${baseSlug}${presetTag}.wav`;
      const id = await createStudioHandoff({
        sourceTool: 'audio',
        targetTool: 'cut',
        mode: 'media',
        name: filename,
        blob: wavBlob,
      });
      navigate(`/cut?handoff=${encodeURIComponent(id)}`);
    } finally {
      setSendingToCut(false);
    }
  };

  const handleRegenerateDemo = () => {
    setHasRecordedTake(false);
    const demoBlob = createDemoAudioBlob();
    loadAudioBlob(demoBlob, 'studio-demo-synth.wav', true);
  };

  const activePresetMeta = getAudioCleanupMeta(cleanupPreset);

  return (
    <div className="workspace-page">
      <EditorToolbar
        toolId="audio"
        toolLabel="Audio"
        projectName={projectName}
        onProjectNameChange={setProjectName}
        saveStatus={saveStatus}
        actions={
          <>
            <input
              ref={fileInputRef}
              id="audio-file-input"
              type="file"
              accept="audio/*"
              onChange={handleFileChange}
              style={{ display: 'none' }}
            />
            <button
              id="audio-upload-btn"
              type="button"
              className="btn btn-sm"
              onClick={() => fileInputRef.current?.click()}
            >
              <Upload size={14} /> Load Audio
            </button>
            <button
              id="audio-demo-btn"
              type="button"
              className="btn btn-sm"
              onClick={handleRegenerateDemo}
            >
              <Sparkles size={14} /> Synth Demo
            </button>
            <button
              id="audio-send-to-cut-btn"
              type="button"
              className="btn btn-sm btn-active"
              disabled={!isReady || sendingToCut}
              onClick={() => void handleSendToCut()}
              title="Render cleaned WAV offline and send directly to Gleedwave Cut"
            >
              {sendingToCut ? (
                <Loader2 size={13} className="spin" />
              ) : (
                <Send size={13} />
              )}
              Send to Cut
            </button>
          </>
        }
        exportId="audio-export-wav-btn"
        exportLabel={processingExport ? 'Rendering…' : 'Export WAV'}
        onExport={() => void handleExportCleanedWav()}
        exportDisabled={!isReady || processingExport}
      />

      <div className="workspace-body-padded audio-batch2-layout">
        {/* 1. Voice Recorder Bar with Live Web Audio Waveform Meter */}
        <section
          className="glass-panel audio-recorder-bar"
          aria-label="Voice Recorder"
        >
          <div className="audio-rec-left">
            <div className="audio-rec-badge">
              <Mic size={15} color={recState === 'recording' ? '#ef4444' : '#3b82f6'} />
              <div>
                <div className="audio-rec-title">Record Voice</div>
                <div className="audio-rec-sub">
                  {recState === 'recording'
                    ? 'Live microphone capture…'
                    : recState === 'paused'
                      ? 'Recording paused'
                      : hasRecordedTake
                        ? 'Take loaded below · Click Retake for another pass'
                        : '100% browser MediaRecorder + Web Audio meter'}
                </div>
              </div>
            </div>

            <div className="audio-rec-controls">
              {recState === 'idle' ? (
                <button
                  id="audio-rec-start-btn"
                  type="button"
                  className="btn audio-rec-primary-btn"
                  onClick={() => void startVoiceRecording()}
                >
                  <Mic size={14} /> Record Voice
                </button>
              ) : (
                <>
                  <button
                    id="audio-rec-pause-btn"
                    type="button"
                    className="btn"
                    onClick={handlePauseResumeRecording}
                  >
                    {recState === 'paused' ? <Play size={14} /> : <Pause size={14} />}
                    {recState === 'paused' ? 'Resume' : 'Pause'}
                  </button>
                  <button
                    id="audio-rec-stop-btn"
                    type="button"
                    className="btn audio-rec-primary-btn"
                    onClick={handleStopRecording}
                  >
                    <Square size={12} fill="currentColor" /> Stop
                  </button>
                </>
              )}

              {(recState !== 'idle' || hasRecordedTake) && (
                <button
                  id="audio-rec-retake-btn"
                  type="button"
                  className="btn"
                  onClick={handleRetakeRecording}
                  title="Discard current take and start fresh"
                >
                  <RefreshCw size={13} /> Retake
                </button>
              )}
            </div>
          </div>

          <div className="audio-rec-right">
            <canvas
              ref={recMeterCanvasRef}
              id="audio-rec-meter-canvas"
              width={240}
              height={36}
              className="audio-rec-meter-canvas"
              aria-label="Live microphone waveform level meter"
            />
            <span
              className={`chip mono ${recState === 'recording' ? 'audio-rec-clock-live' : ''}`}
            >
              {recState === 'recording' ? '● ' : ''}
              {formatRecTimer(recSeconds)}
            </span>
          </div>

          {recError && (
            <div className="audio-rec-error" role="alert">
              {recError}
            </div>
          )}
        </section>

        {/* 2. Main Waveform Stage & Transport */}
        <div className="glass-panel audio-stage">
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
              flexWrap: 'wrap',
            }}
          >
            <div>
              <div style={{ fontWeight: 700, fontSize: '0.96rem' }}>{trackName}</div>
              <div className="audio-muted-note">{statusNote}</div>
            </div>
            <div className="chip mono">
              {formatTime(currentTime)} / {formatTime(duration)}
            </div>
          </div>

          <div className="waveform-box">
            <div ref={waveformRef} aria-label="Audio waveform visualizer" />
          </div>

          <div className="audio-transport">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
              <button
                id="audio-play-pause-btn"
                type="button"
                className="btn btn-primary"
                onClick={handlePlayPause}
                disabled={!isReady}
              >
                {isPlaying ? <Pause size={15} /> : <Play size={15} />}
                {isPlaying ? 'Pause' : 'Play'}
              </button>

              <button
                id="audio-play-region-btn"
                type="button"
                className="btn"
                onClick={handlePlayTrimRegion}
                disabled={!isReady}
              >
                <Scissors size={15} /> Play Selection
              </button>

              <button
                id="audio-loop-btn"
                type="button"
                className={`btn ${loopRegion ? 'btn-active' : ''}`}
                onClick={() => patchAudio({ loopRegion: !loopRegion })}
                disabled={!isReady}
              >
                <Repeat size={15} /> Loop Trim
              </button>

              <button
                type="button"
                className="btn"
                onClick={() => wsRef.current?.setTime(0)}
                disabled={!isReady}
              >
                <RotateCcw size={15} /> Rewind
              </button>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
              <label className="audio-inline-ctrl">
                <Volume2 size={15} />
                <input
                  type="range"
                  min={0}
                  max={1}
                  step={0.05}
                  value={volume}
                  onChange={(e) => patchAudio({ volume: Number(e.target.value) })}
                  className="range-input"
                  style={{ width: 92 }}
                />
              </label>

              <label className="audio-inline-ctrl">
                <span>Speed</span>
                <select
                  className="select-input mono"
                  style={{ width: 78, padding: '5px 8px' }}
                  value={playbackRate}
                  onChange={(e) =>
                    patchAudio({ playbackRate: Number(e.target.value) })
                  }
                >
                  <option value={0.5}>0.5x</option>
                  <option value={0.75}>0.75x</option>
                  <option value={1}>1.0x</option>
                  <option value={1.25}>1.25x</option>
                  <option value={1.5}>1.5x</option>
                  <option value={2}>2.0x</option>
                </select>
              </label>
            </div>
          </div>
        </div>

        {/* 3. Podcast Cleanup & Noise Gate Panel (Real-Time Web Audio + Offline WAV) */}
        <section
          className="glass-panel audio-cleanup-panel"
          aria-label="Web Audio Podcast Cleanup Presets"
        >
          <div className="audio-cleanup-head">
            <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
              <SlidersHorizontal size={15} color="#3b82f6" />
              <div>
                <div className="audio-rec-title">Podcast &amp; Voice Cleanup (Web Audio DSP)</div>
                <div className="audio-rec-sub">
                  {activePresetMeta.details}
                </div>
              </div>
            </div>
            <span className="chip mono">
              Active: {activePresetMeta.label}
              {noiseGateEnabled ? ` · Gate ${noiseGateThresholdDb} dB` : ''}
            </span>
          </div>

          <div className="audio-cleanup-grid">
            <div className="audio-preset-cards" role="radiogroup" aria-label="Audio cleanup presets">
              {AUDIO_CLEANUP_PRESETS.map((preset) => {
                const isActive = cleanupPreset === preset.id;
                return (
                  <button
                    key={preset.id}
                    id={`audio-preset-${preset.id}`}
                    type="button"
                    role="radio"
                    aria-checked={isActive}
                    className={`audio-preset-card ${isActive ? 'active' : ''}`}
                    onClick={() => {
                      patchAudio({ cleanupPreset: preset.id });
                      setStatusNote(
                        `Applied "${preset.label}" cleanup (${preset.tagline}) — live in playback & WAV export.`,
                      );
                    }}
                  >
                    <div className="audio-preset-card-top">
                      <strong>{preset.label}</strong>
                      {isActive && <ShieldCheck size={13} color="#3b82f6" />}
                    </div>
                    <span>{preset.tagline}</span>
                  </button>
                );
              })}
            </div>

            <div className="audio-gate-box">
              <div className="audio-gate-head">
                <label className="audio-gate-toggle">
                  <input
                    id="audio-noise-gate-toggle"
                    type="checkbox"
                    checked={noiseGateEnabled}
                    onChange={(e) =>
                      patchAudio({ noiseGateEnabled: e.target.checked })
                    }
                  />
                  <span>Noise Gate</span>
                </label>
                <span
                  className={`audio-gate-led mono ${
                    !noiseGateEnabled
                      ? 'bypass'
                      : gateOpenVisual
                        ? 'open'
                        : 'closed'
                  }`}
                >
                  {!noiseGateEnabled
                    ? 'OFF'
                    : gateOpenVisual
                      ? 'OPEN'
                      : 'GATED'}
                </span>
              </div>

              <label className="audio-gate-slider-wrap">
                <span className="control-label-row">
                  <span>Gate Threshold</span>
                  <strong className="mono">{noiseGateThresholdDb} dB</strong>
                </span>
                <input
                  id="audio-noise-gate-threshold"
                  type="range"
                  min={-60}
                  max={-10}
                  step={1}
                  value={noiseGateThresholdDb}
                  disabled={!noiseGateEnabled}
                  onChange={(e) =>
                    patchAudio({ noiseGateThresholdDb: Number(e.target.value) })
                  }
                  className="range-input"
                />
              </label>
              <div className="audio-rec-sub">
                Attenuates room hiss below threshold in real time &amp; offline WAV export.
              </div>
            </div>
          </div>
        </section>

        {/* 4. Trim Range & Offline WAV Info */}
        <div className="audio-trim-grid">
          <div className="glass-panel audio-card">
            <span className="metric-label">Trim In (Start)</span>
            <div className="metric-value mono">{formatTime(trimStart)}</div>
            <input
              type="range"
              min={0}
              max={Math.max(0.1, duration)}
              step={0.05}
              value={trimStart}
              onChange={(e) => handleTrimInput('start', Number(e.target.value))}
              className="range-input"
              disabled={!isReady}
            />
          </div>

          <div className="glass-panel audio-card">
            <span className="metric-label">Trim Out (End)</span>
            <div className="metric-value mono">{formatTime(trimEnd)}</div>
            <input
              type="range"
              min={0}
              max={Math.max(0.1, duration)}
              step={0.05}
              value={trimEnd}
              onChange={(e) => handleTrimInput('end', Number(e.target.value))}
              className="range-input"
              disabled={!isReady}
            />
          </div>

          <div className="glass-panel audio-card">
            <span className="metric-label">Selection Duration</span>
            <div className="metric-value mono">
              {formatTime(Math.max(0, trimEnd - trimStart))}
            </div>
            <span className="metric-sub">
              OfflineAudioContext bakes cleanup &amp; gate into 16-bit WAV locally.
            </span>
          </div>
        </div>
      </div>
    </div>
  );
}
