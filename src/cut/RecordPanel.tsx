import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Circle,
  Mic,
  MicOff,
  Monitor,
  Pause,
  PictureInPicture2,
  Play,
  Plus,
  RotateCcw,
  Square,
  Timer,
} from 'lucide-react';
import type { MediaAsset } from './types';

export type InTabRecordMode = 'screen' | 'camera' | 'pip';

interface RecordPanelProps {
  onSaveRecording: (blob: Blob, filename: string) => Promise<MediaAsset | null>;
  onAddRecordedAssetToTimeline: (asset: MediaAsset) => void;
  onStatus: (msg: string) => void;
}

function fmtRecClock(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  const secs = Math.floor(totalSeconds % 60);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function pickSupportedRecorderMime(): string {
  if (typeof MediaRecorder === 'undefined') return 'video/webm';
  const candidates = [
    'video/webm;codecs=vp9,opus',
    'video/webm;codecs=vp8,opus',
    'video/webm',
    'video/mp4',
  ];
  for (const mime of candidates) {
    if (MediaRecorder.isTypeSupported(mime)) return mime;
  }
  return '';
}

const MODE_CARDS: {
  id: InTabRecordMode;
  label: string;
  desc: string;
  Icon: typeof Monitor;
}[] = [
  {
    id: 'screen',
    label: 'Record Screen',
    desc: 'Capture tab, window, or full display',
    Icon: Monitor,
  },
  {
    id: 'camera',
    label: 'Record Camera',
    desc: 'Capture webcam video & microphone',
    Icon: Camera,
  },
  {
    id: 'pip',
    label: 'Camera + Screen (PiP)',
    desc: 'Screen capture with rounded webcam overlay',
    Icon: PictureInPicture2,
  },
];

export function RecordPanel({
  onSaveRecording,
  onAddRecordedAssetToTimeline,
  onStatus,
}: RecordPanelProps) {
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const activeStreamRef = useRef<MediaStream | null>(null);
  const auxStreamsRef = useRef<MediaStream[]>([]);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const countdownTimerRef = useRef<number | null>(null);
  const pipRafRef = useRef<number | null>(null);
  const meterRafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const [mode, setMode] = useState<InTabRecordMode>('screen');
  const [includeMic, setIncludeMic] = useState(true);
  const [useCountdown, setUseCountdown] = useState(true);
  const [autoDropTimeline, setAutoDropTimeline] = useState(true);
  const [countdownVal, setCountdownVal] = useState<number | null>(null);
  const [phase, setPhase] = useState<
    'idle' | 'preview' | 'countdown' | 'recording' | 'paused' | 'saving' | 'saved'
  >('idle');
  const [elapsedSec, setElapsedSec] = useState(0);
  const [micLevel, setMicLevel] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [savedAsset, setSavedAsset] = useState<MediaAsset | null>(null);
  const [addedToTimeline, setAddedToTimeline] = useState(false);

  const stopAllMedia = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (countdownTimerRef.current !== null) {
      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    if (pipRafRef.current !== null) {
      cancelAnimationFrame(pipRafRef.current);
      pipRafRef.current = null;
    }
    if (meterRafRef.current !== null) {
      cancelAnimationFrame(meterRafRef.current);
      meterRafRef.current = null;
    }
    if (audioCtxRef.current) {
      void audioCtxRef.current.close().catch(() => {});
      audioCtxRef.current = null;
    }
    if (activeStreamRef.current) {
      activeStreamRef.current.getTracks().forEach((t) => t.stop());
      activeStreamRef.current = null;
    }
    for (const s of auxStreamsRef.current) {
      s.getTracks().forEach((t) => t.stop());
    }
    auxStreamsRef.current = [];
    if (previewVideoRef.current) {
      previewVideoRef.current.srcObject = null;
    }
    setMicLevel(0);
  }, []);

  useEffect(() => {
    return () => {
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        try {
          recorderRef.current.stop();
        } catch {
          // ignore
        }
      }
      stopAllMedia();
    };
  }, [stopAllMedia]);

  const startMicMeter = useCallback((stream: MediaStream) => {
    if (stream.getAudioTracks().length === 0) {
      setMicLevel(0);
      return;
    }
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      audioCtxRef.current = ctx;
      const src = ctx.createMediaStreamSource(stream);
      const analyser = ctx.createAnalyser();
      analyser.fftSize = 256;
      src.connect(analyser);
      const buf = new Uint8Array(analyser.fftSize);
      const tick = () => {
        analyser.getByteTimeDomainData(buf);
        let peak = 0;
        for (let i = 0; i < buf.length; i += 1) {
          const v = Math.abs(buf[i] - 128) / 128;
          if (v > peak) peak = v;
        }
        setMicLevel(Math.min(1, peak * 2.1));
        meterRafRef.current = requestAnimationFrame(tick);
      };
      meterRafRef.current = requestAnimationFrame(tick);
    } catch {
      setMicLevel(0);
    }
  }, []);

  const acquireStream = useCallback(
    async (targetMode: InTabRecordMode): Promise<MediaStream | null> => {
      setErrorMsg(null);
      if (!navigator.mediaDevices) {
        setErrorMsg('Media capture APIs are unavailable in this browser context.');
        return null;
      }

      try {
        if (targetMode === 'camera') {
          const camStream = await navigator.mediaDevices.getUserMedia({
            video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
            audio: includeMic,
          });
          activeStreamRef.current = camStream;
          return camStream;
        }

        if (targetMode === 'screen') {
          const dispStream = await navigator.mediaDevices.getDisplayMedia({
            video: { frameRate: { ideal: 30 } },
            audio: true,
          });
          auxStreamsRef.current.push(dispStream);
          const tracks: MediaStreamTrack[] = [...dispStream.getVideoTracks()];
          const sysAudio = dispStream.getAudioTracks();

          let micStream: MediaStream | null = null;
          if (includeMic) {
            try {
              micStream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
              auxStreamsRef.current.push(micStream);
            } catch {
              micStream = null;
            }
          }

          if (micStream) {
            tracks.push(...micStream.getAudioTracks());
          } else if (sysAudio.length > 0) {
            tracks.push(...sysAudio);
          }

          const combined = new MediaStream(tracks);
          activeStreamRef.current = combined;
          return combined;
        }

        // Camera + Screen (PiP) live Canvas 2D compositor stream
        const dispStream = await navigator.mediaDevices.getDisplayMedia({
          video: { frameRate: { ideal: 30 } },
          audio: true,
        });
        auxStreamsRef.current.push(dispStream);

        const camStream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 640 }, height: { ideal: 360 }, frameRate: { ideal: 30 } },
          audio: includeMic,
        });
        auxStreamsRef.current.push(camStream);

        const screenVid = document.createElement('video');
        screenVid.srcObject = dispStream;
        screenVid.muted = true;
        screenVid.playsInline = true;
        await screenVid.play().catch(() => {});

        const camVid = document.createElement('video');
        camVid.srcObject = camStream;
        camVid.muted = true;
        camVid.playsInline = true;
        await camVid.play().catch(() => {});

        const canvas = document.createElement('canvas');
        canvas.width = 1280;
        canvas.height = 720;
        const ctx = canvas.getContext('2d');

        const drawPipLoop = () => {
          if (ctx) {
            ctx.fillStyle = '#09090b';
            ctx.fillRect(0, 0, canvas.width, canvas.height);
            if (screenVid.readyState >= 2) {
              ctx.drawImage(screenVid, 0, 0, canvas.width, canvas.height);
            }
            if (camVid.readyState >= 2) {
              const pipW = 280;
              const pipH = 158;
              const pad = 22;
              const x = canvas.width - pipW - pad;
              const y = canvas.height - pipH - pad;
              ctx.save();
              ctx.beginPath();
              ctx.roundRect(x, y, pipW, pipH, 14);
              ctx.clip();
              ctx.drawImage(camVid, x, y, pipW, pipH);
              ctx.restore();
              ctx.strokeStyle = 'rgba(124, 92, 255, 0.9)';
              ctx.lineWidth = 3;
              ctx.beginPath();
              ctx.roundRect(x, y, pipW, pipH, 14);
              ctx.stroke();
            }
          }
          pipRafRef.current = requestAnimationFrame(drawPipLoop);
        };
        pipRafRef.current = requestAnimationFrame(drawPipLoop);

        const canvasStream = canvas.captureStream(30);
        const tracks: MediaStreamTrack[] = [...canvasStream.getVideoTracks()];
        if (camStream.getAudioTracks().length > 0) {
          tracks.push(...camStream.getAudioTracks());
        } else if (dispStream.getAudioTracks().length > 0) {
          tracks.push(...dispStream.getAudioTracks());
        }
        const combined = new MediaStream(tracks);
        activeStreamRef.current = combined;
        return combined;
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Capture permission was denied or no capture device is available.';
        setErrorMsg(msg);
        stopAllMedia();
        return null;
      }
    },
    [includeMic, stopAllMedia],
  );

  const beginMediaRecorder = useCallback(
    (stream: MediaStream) => {
      chunksRef.current = [];
      const mimeType = pickSupportedRecorderMime();
      const rec = mimeType ? new MediaRecorder(stream, { mimeType }) : new MediaRecorder(stream);
      recorderRef.current = rec;

      rec.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      rec.onstop = () => {
        const blob = new Blob(chunksRef.current, {
          type: mimeType || 'video/webm',
        });
        stopAllMedia();
        setPhase('saving');
        const ext = (mimeType || 'video/webm').includes('mp4') ? 'mp4' : 'webm';
        const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
        const filename = `recording-${mode}-${stamp}.${ext}`;
        void onSaveRecording(blob, filename).then((asset) => {
          if (asset) {
            setSavedAsset(asset);
            setPhase('saved');
            if (autoDropTimeline) {
              onAddRecordedAssetToTimeline(asset);
              setAddedToTimeline(true);
              onStatus(`Saved "${asset.name}" to Media and added to timeline.`);
            } else {
              onStatus(`Saved "${asset.name}" to project Media.`);
            }
          } else {
            setPhase('idle');
            setErrorMsg('Unable to save recording to project Media.');
          }
        });
      };

      rec.start(500);
      setElapsedSec(0);
      setPhase('recording');
      timerRef.current = window.setInterval(() => {
        setElapsedSec((prev) => prev + 1);
      }, 1000);
    },
    [autoDropTimeline, mode, onAddRecordedAssetToTimeline, onSaveRecording, onStatus, stopAllMedia],
  );

  const handleStart = async () => {
    setSavedAsset(null);
    setAddedToTimeline(false);
    const stream = await acquireStream(mode);
    if (!stream) return;

    if (previewVideoRef.current) {
      previewVideoRef.current.srcObject = stream;
      void previewVideoRef.current.play().catch(() => {});
    }
    startMicMeter(stream);

    if (useCountdown) {
      setPhase('countdown');
      setCountdownVal(3);
      let left = 3;
      countdownTimerRef.current = window.setInterval(() => {
        left -= 1;
        if (left <= 0) {
          if (countdownTimerRef.current !== null) {
            window.clearInterval(countdownTimerRef.current);
            countdownTimerRef.current = null;
          }
          setCountdownVal(null);
          beginMediaRecorder(stream);
        } else {
          setCountdownVal(left);
        }
      }, 1000);
    } else {
      beginMediaRecorder(stream);
    }
  };

  const handleStop = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    } else {
      stopAllMedia();
      setPhase('idle');
    }
  };

  const handleTogglePause = () => {
    const rec = recorderRef.current;
    if (!rec) return;
    if (rec.state === 'recording') {
      rec.pause();
      if (timerRef.current !== null) {
        window.clearInterval(timerRef.current);
        timerRef.current = null;
      }
      setPhase('paused');
    } else if (rec.state === 'paused') {
      rec.resume();
      timerRef.current = window.setInterval(() => {
        setElapsedSec((prev) => prev + 1);
      }, 1000);
      setPhase('recording');
    }
  };

  const isLive = phase === 'recording' || phase === 'paused' || phase === 'countdown';

  return (
    <div id="cut-record-panel" className="cut-record-panel">
      <div className="cut-record-mode-list" role="radiogroup" aria-label="Recording source mode">
        {MODE_CARDS.map(({ id, label, desc, Icon }) => {
          const active = mode === id;
          return (
            <button
              key={id}
              id={`cut-record-mode-${id}`}
              type="button"
              role="radio"
              aria-checked={active}
              disabled={isLive}
              className={`cut-record-mode-card ${active ? 'active' : ''}`}
              onClick={() => setMode(id)}
            >
              <span className="cut-record-mode-icon">
                <Icon size={16} />
              </span>
              <span className="cut-record-mode-text">
                <strong>{label}</strong>
                <small>{desc}</small>
              </span>
            </button>
          );
        })}
      </div>

      {/* Live Preview Stage */}
      <div className="cut-record-preview-box">
        <video ref={previewVideoRef} muted playsInline className="cut-record-video" />
        {!isLive && phase !== 'saved' && (
          <div className="cut-record-idle-overlay">
            <span>
              {mode === 'screen'
                ? 'Ready to capture screen'
                : mode === 'camera'
                  ? 'Ready to capture camera'
                  : 'Ready to capture Screen + Camera PiP'}
            </span>
          </div>
        )}
        {countdownVal !== null && (
          <div className="cut-record-countdown" aria-live="assertive">
            {countdownVal}
          </div>
        )}
        {(phase === 'recording' || phase === 'paused') && (
          <div className="cut-record-live-badge mono">
            <span className={`cut-rec-dot ${phase === 'paused' ? 'paused' : ''}`} />
            <span>{phase === 'paused' ? 'PAUSED' : 'REC'}</span>
            <span>{fmtRecClock(elapsedSec)}</span>
          </div>
        )}
      </div>

      {/* Options */}
      <div className="cut-record-options">
        <label className="cut-shell-toggle-row">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            {includeMic ? <Mic size={14} /> : <MicOff size={14} />}
            <span>Microphone Audio</span>
          </span>
          <input
            id="cut-record-mic-toggle"
            type="checkbox"
            disabled={isLive}
            checked={includeMic}
            onChange={(e) => setIncludeMic(e.target.checked)}
          />
        </label>
        <label className="cut-shell-toggle-row">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Timer size={14} />
            <span>3s Countdown</span>
          </span>
          <input
            id="cut-record-countdown-toggle"
            type="checkbox"
            disabled={isLive}
            checked={useCountdown}
            onChange={(e) => setUseCountdown(e.target.checked)}
          />
        </label>
        <label className="cut-shell-toggle-row">
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
            <Plus size={14} />
            <span>Auto-drop onto timeline</span>
          </span>
          <input
            id="cut-record-autodrop-toggle"
            type="checkbox"
            disabled={isLive}
            checked={autoDropTimeline}
            onChange={(e) => setAutoDropTimeline(e.target.checked)}
          />
        </label>

        {includeMic && isLive && (
          <div className="cut-record-mic-meter" aria-label="Microphone level">
            <div className="cut-record-mic-fill" style={{ width: `${Math.round(micLevel * 100)}%` }} />
          </div>
        )}
      </div>

      {errorMsg && (
        <div className="cut-record-error" role="alert">
          {errorMsg}
        </div>
      )}

      {/* Primary Action Controls */}
      <div className="cut-record-actions">
        {!isLive ? (
          <button
            id="cut-record-start-btn"
            type="button"
            className="cut-record-primary-btn"
            disabled={phase === 'saving'}
            onClick={() => void handleStart()}
          >
            <Circle size={14} fill="currentColor" />
            <span>
              {phase === 'saving'
                ? 'Saving Recording…'
                : mode === 'screen'
                  ? 'Start Screen Recording'
                  : mode === 'camera'
                    ? 'Start Camera Recording'
                    : 'Start Camera + Screen (PiP)'}
            </span>
          </button>
        ) : (
          <div className="cut-record-live-controls">
            <button
              id="cut-record-pause-btn"
              type="button"
              className="cut-shell-action-btn"
              onClick={handleTogglePause}
            >
              {phase === 'paused' ? <Play size={14} /> : <Pause size={14} />}
              <span>{phase === 'paused' ? 'Resume' : 'Pause'}</span>
            </button>
            <button
              id="cut-record-stop-btn"
              type="button"
              className="cut-record-stop-btn"
              onClick={handleStop}
            >
              <Square size={14} fill="currentColor" />
              <span>Stop &amp; Save</span>
            </button>
          </div>
        )}
      </div>

      {savedAsset && phase === 'saved' && (
        <div className="cut-record-saved-card" id="cut-record-saved-card">
          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
            <CheckCircle2 size={14} color="#22c55e" />
            <strong>Saved to Media</strong>
          </div>
          <small>{savedAsset.name}</small>
          <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
            {!addedToTimeline && (
              <button
                type="button"
                className="cut-shell-action-btn"
                onClick={() => {
                  onAddRecordedAssetToTimeline(savedAsset);
                  setAddedToTimeline(true);
                }}
              >
                <Plus size={12} /> Add to Timeline
              </button>
            )}
            <button
              type="button"
              className="cut-micro-btn"
              onClick={() => {
                setSavedAsset(null);
                setPhase('idle');
              }}
            >
              <RotateCcw size={12} /> Record Again
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
