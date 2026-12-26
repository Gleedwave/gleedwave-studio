import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  Disc3,
  Drum,
  Headphones,
  Mic,
  Pause,
  Piano,
  Play,
  Plus,
  RefreshCw,
  Square,
  Timer,
} from 'lucide-react';
import {
  DRUM_LANES,
  SYNTH_PRESETS,
  type BottomDockTab,
  type DrumLaneId,
  type DrumPattern,
  type SynthPresetId,
} from '../types';

interface BottomInstrumentDockProps {
  open: boolean;
  activeTab: BottomDockTab;
  onTabChange: (tab: BottomDockTab) => void;
  onClose: () => void;
  bpm: number;
  synthPreset: SynthPresetId;
  onSynthPresetChange: (preset: SynthPresetId) => void;
  onPlaySynthNote: (midi: number, preset: SynthPresetId) => void;
  onBounceSynthPhrase: (preset: SynthPresetId, notes: number[]) => void;
  drumPattern: DrumPattern;
  activeDrumStep: number;
  onUpdateDrumPattern: (next: DrumPattern) => void;
  onAuditionDrum: (lane: DrumLaneId) => void;
  onBounceDrumPattern: () => void;
  armedTrackName: string;
  onRecordingComplete: (blob: Blob, name: string) => void;
  onRecordingStateChange: (recording: boolean) => void;
}

interface PianoKeyDef {
  noteOffset: number; // semitones from C
  label: string;
  kbd: string;
  isBlack: boolean;
}

const PIANO_KEYS: PianoKeyDef[] = [
  { noteOffset: 0, label: 'C', kbd: 'A', isBlack: false },
  { noteOffset: 1, label: 'C#', kbd: 'W', isBlack: true },
  { noteOffset: 2, label: 'D', kbd: 'S', isBlack: false },
  { noteOffset: 3, label: 'D#', kbd: 'E', isBlack: true },
  { noteOffset: 4, label: 'E', kbd: 'D', isBlack: false },
  { noteOffset: 5, label: 'F', kbd: 'F', isBlack: false },
  { noteOffset: 6, label: 'F#', kbd: 'T', isBlack: true },
  { noteOffset: 7, label: 'G', kbd: 'G', isBlack: false },
  { noteOffset: 8, label: 'G#', kbd: 'Y', isBlack: true },
  { noteOffset: 9, label: 'A', kbd: 'H', isBlack: false },
  { noteOffset: 10, label: 'A#', kbd: 'U', isBlack: true },
  { noteOffset: 11, label: 'B', kbd: 'J', isBlack: false },
  { noteOffset: 12, label: 'C+', kbd: 'K', isBlack: false },
];

const KBD_TO_OFFSET = new Map<string, number>(
  PIANO_KEYS.map((k) => [k.kbd.toLowerCase(), k.noteOffset]),
);

const DRUM_PRESETS: Record<string, Record<DrumLaneId, number[]>> = {
  boombap: {
    kick: [1, 0, 0, 0, 0, 0, 0.85, 0, 1, 0, 0.75, 0, 0, 0, 0, 0],
    snare: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
    clap: [0, 0, 0, 0, 0.8, 0, 0, 0, 0, 0, 0, 0, 0.85, 0, 0, 0.4],
    hihat: [0.8, 0, 0.6, 0, 0.8, 0, 0.6, 0.4, 0.8, 0, 0.6, 0, 0.8, 0, 0.6, 0.5],
    openhat: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.75, 0],
    perc: [0, 0, 0, 0.5, 0, 0, 0, 0, 0, 0, 0.55, 0, 0, 0, 0, 0],
  },
  house: {
    kick: [1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 0],
    snare: [0, 0, 0, 0, 0.6, 0, 0, 0, 0, 0, 0, 0, 0.6, 0, 0, 0],
    clap: [0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0],
    hihat: [0, 0.4, 0, 0.4, 0, 0.4, 0, 0.4, 0, 0.4, 0, 0.4, 0, 0.4, 0, 0.4],
    openhat: [0, 0, 0.85, 0, 0, 0, 0.85, 0, 0, 0, 0.85, 0, 0, 0, 0.85, 0],
    perc: [0, 0, 0, 0.6, 0, 0, 0.5, 0, 0, 0, 0, 0.6, 0, 0, 0.5, 0],
  },
  trap: {
    kick: [1, 0, 0, 0, 0, 0, 0.9, 0, 0, 0, 0.9, 0, 0, 0, 0, 0],
    snare: [0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0, 0, 0],
    clap: [0, 0, 0, 0, 0, 0, 0, 0, 0.95, 0, 0, 0, 0, 0, 0, 0.5],
    hihat: [0.8, 0.5, 0.7, 0.5, 0.8, 0.5, 0.7, 0.9, 0.8, 0.5, 0.7, 0.5, 0.8, 0.9, 0.9, 0.7],
    openhat: [0, 0, 0, 0, 0.75, 0, 0, 0, 0, 0, 0, 0, 0.75, 0, 0, 0],
    perc: [0, 0, 0, 0, 0, 0.6, 0, 0, 0, 0, 0, 0, 0, 0.6, 0, 0],
  },
};

export function BottomInstrumentDock({
  open,
  activeTab,
  onTabChange,
  onClose,
  bpm,
  synthPreset,
  onSynthPresetChange,
  onPlaySynthNote,
  onBounceSynthPhrase,
  drumPattern,
  activeDrumStep,
  onUpdateDrumPattern,
  onAuditionDrum,
  onBounceDrumPattern,
  armedTrackName,
  onRecordingComplete,
  onRecordingStateChange,
}: BottomInstrumentDockProps) {
  const [octave, setOctave] = useState(4);
  const [activeKeys, setActiveKeys] = useState<number[]>([]);
  const [recentPhrase, setRecentPhrase] = useState<number[]>([60, 64, 67, 71, 72, 67, 64, 60]);

  // Mic Recorder state
  const [recState, setRecState] = useState<'idle' | 'countdown' | 'recording' | 'paused'>('idle');
  const [countdownNum, setCountdownNum] = useState(3);
  const [useCountdown, setUseCountdown] = useState(true);
  const [inputMonitor, setInputMonitor] = useState(false);
  const [recSec, setRecSec] = useState(0);
  const [recError, setRecError] = useState<string | null>(null);

  const meterCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const recCtxRef = useRef<AudioContext | null>(null);
  const recTimerRef = useRef<number | null>(null);
  const recRafRef = useRef<number | null>(null);
  const discardRef = useRef(false);

  const triggerNote = useCallback(
    (offset: number) => {
      const midi = octave * 12 + offset;
      onPlaySynthNote(midi, synthPreset);
      setActiveKeys((prev) => (prev.includes(offset) ? prev : [...prev, offset]));
      setRecentPhrase((prev) => [...prev.slice(-7), midi]);
      window.setTimeout(() => {
        setActiveKeys((prev) => prev.filter((k) => k !== offset));
      }, 240);
    },
    [octave, synthPreset, onPlaySynthNote],
  );

  // Computer keyboard A-K + W,E,T,Y,U playback when Synth tab is open
  useEffect(() => {
    if (!open || activeTab !== 'synth') return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.repeat || e.metaKey || e.ctrlKey || e.altKey) return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return;
      const offset = KBD_TO_OFFSET.get(e.key.toLowerCase());
      if (offset !== undefined) {
        e.preventDefault();
        triggerNote(offset);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, activeTab, triggerNote]);

  const cleanupMic = useCallback(() => {
    if (recTimerRef.current !== null) {
      window.clearInterval(recTimerRef.current);
      recTimerRef.current = null;
    }
    if (recRafRef.current !== null) {
      cancelAnimationFrame(recRafRef.current);
      recRafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (recCtxRef.current) {
      void recCtxRef.current.close().catch(() => {});
      recCtxRef.current = null;
    }
  }, []);

  useEffect(() => () => cleanupMic(), [cleanupMic]);

  const beginActualRecording = useCallback(async () => {
    setRecError(null);
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setRecError('Microphone capture is unavailable in this browser context.');
      setRecState('idle');
      onRecordingStateChange(false);
      return;
    }

    try {
      cleanupMic();
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false },
        video: false,
      });
      streamRef.current = stream;

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      let analyser: AnalyserNode | null = null;
      if (AudioCtx) {
        const ctx = new AudioCtx();
        recCtxRef.current = ctx;
        const src = ctx.createMediaStreamSource(stream);
        analyser = ctx.createAnalyser();
        analyser.fftSize = 256;
        src.connect(analyser);
        if (inputMonitor) {
          const monGain = ctx.createGain();
          monGain.gain.value = 0.65;
          src.connect(monGain);
          monGain.connect(ctx.destination);
        }
      }

      chunksRef.current = [];
      discardRef.current = false;
      const mime = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
        ? 'audio/webm;codecs=opus'
        : MediaRecorder.isTypeSupported('audio/webm')
          ? 'audio/webm'
          : '';
      const rec = mime ? new MediaRecorder(stream, { mimeType: mime }) : new MediaRecorder(stream);
      recorderRef.current = rec;

      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      rec.onstop = () => {
        const discard = discardRef.current;
        const chunks = [...chunksRef.current];
        const finalMime = rec.mimeType || mime || 'audio/webm';
        cleanupMic();
        setRecState('idle');
        onRecordingStateChange(false);
        if (discard) return;
        const blob = new Blob(chunks, { type: finalMime });
        if (blob.size === 0) return;
        const stamp = new Date().toTimeString().slice(0, 8).replace(/:/g, '');
        onRecordingComplete(blob, `mic-take-${stamp}.webm`);
      };

      rec.start(200);
      setRecSec(0);
      setRecState('recording');
      onRecordingStateChange(true);
      recTimerRef.current = window.setInterval(() => setRecSec((s) => s + 1), 1000);

      if (analyser) {
        const buf = new Uint8Array(256);
        const hist = new Array<number>(44).fill(0.06);
        const drawMeter = () => {
          const canvas = meterCanvasRef.current;
          if (canvas && analyser && recorderRef.current?.state === 'recording') {
            analyser.getByteTimeDomainData(buf);
            let sum = 0;
            for (let i = 0; i < buf.length; i += 1) {
              const v = (buf[i] - 128) / 128;
              sum += v * v;
            }
            const rms = Math.min(1, Math.sqrt(sum / buf.length) * 3.8);
            hist.shift();
            hist.push(rms);
            const c = canvas.getContext('2d');
            if (c) {
              c.clearRect(0, 0, canvas.width, canvas.height);
              const gap = 2;
              const bw = (canvas.width - gap * (hist.length - 1)) / hist.length;
              hist.forEach((amp, i) => {
                const h = Math.max(3, amp * (canvas.height - 6));
                c.fillStyle = amp > 0.78 ? '#ef4444' : '#38bdf8';
                c.beginPath();
                c.roundRect(i * (bw + gap), (canvas.height - h) / 2, bw, h, 2);
                c.fill();
              });
            }
          }
          recRafRef.current = requestAnimationFrame(drawMeter);
        };
        recRafRef.current = requestAnimationFrame(drawMeter);
      }
    } catch (err) {
      cleanupMic();
      setRecState('idle');
      onRecordingStateChange(false);
      setRecError(err instanceof Error ? err.message : 'Microphone permission denied.');
    }
  }, [cleanupMic, inputMonitor, onRecordingComplete, onRecordingStateChange]);

  const handleStartMic = () => {
    setRecError(null);
    if (!useCountdown) {
      void beginActualRecording();
      return;
    }
    setRecState('countdown');
    setCountdownNum(3);
    let count = 3;
    const id = window.setInterval(() => {
      count -= 1;
      if (count <= 0) {
        window.clearInterval(id);
        void beginActualRecording();
      } else {
        setCountdownNum(count);
      }
    }, 650);
  };

  const handleStopMic = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      discardRef.current = false;
      recorderRef.current.stop();
    }
  };

  const handlePauseResumeMic = () => {
    const rec = recorderRef.current;
    if (!rec) return;
    if (rec.state === 'recording') {
      rec.pause();
      setRecState('paused');
    } else if (rec.state === 'paused') {
      rec.resume();
      setRecState('recording');
    }
  };

  const handleRetakeMic = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      discardRef.current = true;
      recorderRef.current.stop();
    }
    window.setTimeout(() => handleStartMic(), 120);
  };

  const toggleDrumStep = (lane: DrumLaneId, idx: number) => {
    const cur = drumPattern.steps[lane]?.[idx] ?? 0;
    const nextVal = cur === 0 ? 0.9 : cur >= 0.85 ? 0.5 : 0;
    const nextSteps = [...(drumPattern.steps[lane] ?? new Array(16).fill(0))];
    nextSteps[idx] = nextVal;
    onUpdateDrumPattern({
      ...drumPattern,
      enabled: true,
      steps: {
        ...drumPattern.steps,
        [lane]: nextSteps,
      },
    });
    if (nextVal > 0) {
      onAuditionDrum(lane);
    }
  };

  const applyDrumPreset = (key: 'boombap' | 'house' | 'trap' | 'clear') => {
    if (key === 'clear') {
      onUpdateDrumPattern({
        ...drumPattern,
        steps: {
          kick: new Array(16).fill(0),
          snare: new Array(16).fill(0),
          clap: new Array(16).fill(0),
          hihat: new Array(16).fill(0),
          openhat: new Array(16).fill(0),
          perc: new Array(16).fill(0),
        },
      });
      return;
    }
    onUpdateDrumPattern({
      ...drumPattern,
      enabled: true,
      steps: { ...DRUM_PRESETS[key] },
    });
  };

  if (!open) return null;

  return (
    <section className="as-instrument-dock" aria-label="Playable Instruments and Mic Recorder">
      <div className="as-dock-header">
        <div className="as-dock-tabs" role="tablist">
          <button
            id="audio-dock-tab-synth"
            type="button"
            role="tab"
            aria-selected={activeTab === 'synth'}
            className={`as-dock-tab ${activeTab === 'synth' ? 'active' : ''}`}
            onClick={() => onTabChange('synth')}
          >
            <Piano size={13} />
            <span>Synth Keyboard (A–K)</span>
          </button>
          <button
            id="audio-dock-tab-drums"
            type="button"
            role="tab"
            aria-selected={activeTab === 'drums'}
            className={`as-dock-tab ${activeTab === 'drums' ? 'active' : ''}`}
            onClick={() => onTabChange('drums')}
          >
            <Drum size={13} />
            <span>16-Step Drum Machine</span>
          </button>
          <button
            id="audio-dock-tab-mic"
            type="button"
            role="tab"
            aria-selected={activeTab === 'mic'}
            className={`as-dock-tab ${activeTab === 'mic' ? 'active' : ''}`}
            onClick={() => onTabChange('mic')}
          >
            <Mic size={13} />
            <span>Live Mic Recorder</span>
          </button>
        </div>

        <button
          type="button"
          className="as-icon-btn sm"
          onClick={onClose}
          title="Collapse instruments dock"
          aria-label="Collapse instruments dock"
        >
          <ChevronDown size={14} />
        </button>
      </div>

      {/* TAB 1: PLAYABLE SYNTH KEYBOARD */}
      {activeTab === 'synth' && (
        <div className="as-dock-body as-synth-panel">
          <div className="as-synth-controls">
            <div className="as-chip-row">
              {SYNTH_PRESETS.map((p) => (
                <button
                  key={p.id}
                  id={`audio-synth-preset-${p.id}`}
                  type="button"
                  className={`as-chip-btn ${synthPreset === p.id ? 'active' : ''}`}
                  onClick={() => onSynthPresetChange(p.id)}
                  title={p.desc}
                >
                  {p.label}
                </button>
              ))}
            </div>
            <div className="as-synth-right">
              <div className="as-oct-group">
                <button
                  type="button"
                  className="as-btn as-btn-xs"
                  onClick={() => setOctave((o) => Math.max(2, o - 1))}
                >
                  Oct -
                </button>
                <span className="mono" style={{ fontSize: '0.74rem' }}>
                  C{octave}
                </span>
                <button
                  type="button"
                  className="as-btn as-btn-xs"
                  onClick={() => setOctave((o) => Math.min(6, o + 1))}
                >
                  Oct +
                </button>
              </div>
              <button
                id="audio-synth-bounce-btn"
                type="button"
                className="as-btn as-btn-xs as-btn-primary"
                onClick={() => onBounceSynthPhrase(synthPreset, recentPhrase)}
                title="Render your recent played notes as a WAV clip on the timeline"
              >
                <Plus size={12} /> Bounce Phrase to Track
              </button>
            </div>
          </div>

          <div className="as-piano-keys" role="group" aria-label="Playable Web Audio Synth Keyboard">
            {PIANO_KEYS.map((key) => {
              const isActive = activeKeys.includes(key.noteOffset);
              return (
                <button
                  key={key.noteOffset}
                  id={`audio-piano-key-${key.kbd.toLowerCase()}`}
                  type="button"
                  className={`as-piano-key ${key.isBlack ? 'black' : 'white'} ${isActive ? 'pressed' : ''}`}
                  onMouseDown={() => triggerNote(key.noteOffset)}
                >
                  <span className="as-key-note">{key.label}</span>
                  <kbd className="as-key-kbd">{key.kbd}</kbd>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 2: 16-STEP DRUM MACHINE */}
      {activeTab === 'drums' && (
        <div className="as-dock-body as-drums-panel">
          <div className="as-drums-bar">
            <div className="as-drums-bar-left">
              <label className="as-toggle-label">
                <input
                  id="audio-drums-enable-toggle"
                  type="checkbox"
                  checked={drumPattern.enabled}
                  onChange={(e) =>
                    onUpdateDrumPattern({ ...drumPattern, enabled: e.target.checked })
                  }
                />
                <span>Live Sequencer ({bpm} BPM)</span>
              </label>

              <label className="as-swing-inline">
                <span>Swing</span>
                <input
                  type="range"
                  min={0}
                  max={0.45}
                  step={0.05}
                  value={drumPattern.swing}
                  onChange={(e) =>
                    onUpdateDrumPattern({ ...drumPattern, swing: Number(e.target.value) })
                  }
                  className="as-range as-range-sm"
                />
                <span className="mono">{Math.round(drumPattern.swing * 100)}%</span>
              </label>
            </div>

            <div className="as-drums-bar-right">
              <button
                type="button"
                className="as-btn as-btn-xs"
                onClick={() => applyDrumPreset('boombap')}
              >
                Boom Bap
              </button>
              <button
                type="button"
                className="as-btn as-btn-xs"
                onClick={() => applyDrumPreset('house')}
              >
                House
              </button>
              <button
                type="button"
                className="as-btn as-btn-xs"
                onClick={() => applyDrumPreset('trap')}
              >
                Trap
              </button>
              <button
                type="button"
                className="as-btn as-btn-xs"
                onClick={() => applyDrumPreset('clear')}
              >
                Clear
              </button>
              <button
                id="audio-drums-bounce-btn"
                type="button"
                className="as-btn as-btn-xs as-btn-primary"
                onClick={onBounceDrumPattern}
              >
                <Disc3 size={12} /> Bounce to Timeline
              </button>
            </div>
          </div>

          <div className="as-step-grid" role="grid" aria-label="16-Step Drum Sequencer">
            {DRUM_LANES.map((lane) => {
              const steps = drumPattern.steps[lane.id] ?? new Array(16).fill(0);
              return (
                <div key={lane.id} className="as-step-row" role="row">
                  <button
                    type="button"
                    className="as-step-lane-btn"
                    style={{ borderLeftColor: lane.color }}
                    onClick={() => onAuditionDrum(lane.id)}
                    title={`Audition ${lane.label}`}
                  >
                    <span>{lane.label}</span>
                  </button>
                  <div className="as-step-cells">
                    {steps.map((vel, idx) => {
                      const active = vel > 0.05;
                      const isBeatHead = idx % 4 === 0;
                      const isCurrent = activeDrumStep === idx;
                      return (
                        <button
                          key={idx}
                          id={`audio-step-${lane.id}-${idx}`}
                          type="button"
                          className={`as-step-cell ${active ? 'on' : ''} ${isBeatHead ? 'beat' : ''} ${isCurrent ? 'now' : ''}`}
                          style={
                            active
                              ? {
                                  backgroundColor: lane.color,
                                  opacity: 0.45 + vel * 0.55,
                                }
                              : undefined
                          }
                          onClick={() => toggleDrumStep(lane.id, idx)}
                          aria-label={`${lane.label} step ${idx + 1} ${active ? 'on' : 'off'}`}
                        />
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* TAB 3: LIVE MIC RECORDER */}
      {activeTab === 'mic' && (
        <div className="as-dock-body as-mic-panel">
          <div className="as-mic-left">
            <div className="as-mic-target">
              <Mic size={15} color={recState === 'recording' ? '#ef4444' : 'var(--accent)'} />
              <div>
                <strong>Target Track: {armedTrackName}</strong>
                <span>
                  {recState === 'countdown'
                    ? `Starting in ${countdownNum}…`
                    : recState === 'recording'
                      ? 'Capturing live microphone audio…'
                      : 'Recordings drop directly onto the armed track'}
                </span>
              </div>
            </div>

            <div className="as-mic-actions">
              {recState === 'idle' ? (
                <button
                  id="audio-mic-record-btn"
                  type="button"
                  className="as-btn as-btn-danger"
                  onClick={handleStartMic}
                >
                  <Mic size={13} /> Record
                </button>
              ) : recState === 'countdown' ? (
                <span className="as-countdown-pill mono">{countdownNum}…</span>
              ) : (
                <>
                  <button
                    type="button"
                    className="as-btn as-btn-subtle"
                    onClick={handlePauseResumeMic}
                  >
                    {recState === 'paused' ? <Play size={13} /> : <Pause size={13} />}
                    {recState === 'paused' ? 'Resume' : 'Pause'}
                  </button>
                  <button
                    id="audio-mic-stop-btn"
                    type="button"
                    className="as-btn as-btn-danger"
                    onClick={handleStopMic}
                  >
                    <Square size={12} fill="currentColor" /> Stop &amp; Drop
                  </button>
                  <button
                    type="button"
                    className="as-btn as-btn-subtle"
                    onClick={handleRetakeMic}
                  >
                    <RefreshCw size={12} /> Retake
                  </button>
                </>
              )}

              <label className="as-toggle-label">
                <input
                  type="checkbox"
                  checked={useCountdown}
                  onChange={(e) => setUseCountdown(e.target.checked)}
                />
                <Timer size={12} />
                <span>3-2-1</span>
              </label>

              <label className="as-toggle-label">
                <input
                  type="checkbox"
                  checked={inputMonitor}
                  onChange={(e) => setInputMonitor(e.target.checked)}
                />
                <Headphones size={12} />
                <span>Monitor</span>
              </label>
            </div>
          </div>

          <div className="as-mic-right">
            <canvas
              ref={meterCanvasRef}
              width={220}
              height={40}
              className="as-mic-meter"
              aria-label="Live microphone input meter"
            />
            <span className="as-time-chip mono">
              {String(Math.floor(recSec / 60)).padStart(2, '0')}:
              {String(recSec % 60).padStart(2, '0')}
            </span>
          </div>

          {recError && (
            <div className="as-rec-alert" role="alert">
              {recError}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
