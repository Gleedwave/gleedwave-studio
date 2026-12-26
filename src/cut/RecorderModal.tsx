import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  CheckCircle2,
  Circle,
  Mic,
  Monitor,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Square,
  Timer,
  Video,
  X,
} from 'lucide-react';
import type { MediaAsset } from './types';

export type RecorderSourceMode =
  | 'screen'
  | 'webcam'
  | 'screen-mic'
  | 'webcam-mic';

interface RecorderModalProps {
  open: boolean;
  onClose: () => void;
  onSaveRecording: (blob: Blob, filename: string) => Promise<MediaAsset | null>;
  onAddRecordedAssetToTimeline: (asset: MediaAsset) => void;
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

export function RecorderModal({
  open,
  onClose,
  onSaveRecording,
  onAddRecordedAssetToTimeline,
}: RecorderModalProps) {
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const activeStreamRef = useRef<MediaStream | null>(null);
  const auxStreamsRef = useRef<MediaStream[]>([]);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const countdownTimerRef = useRef<number | null>(null);
  const meterRafRef = useRef<number | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);

  const [sourceMode, setSourceMode] = useState<RecorderSourceMode>('webcam-mic');
  const [useCountdown, setUseCountdown] = useState(true);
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
  }, []);

  useEffect(() => {
    if (!open) {
      if (recorderRef.current && recorderRef.current.state !== 'inactive') {
        recorderRef.current.stop();
      }
      stopAllMedia();
    }
    return () => {
      stopAllMedia();
    };
  }, [open, stopAllMedia]);

  const startMicMeter = useCallback((stream: MediaStream) => {
    if (stream.getAudioTracks().length === 0) {
      setMicLevel(0);
      return;
    }
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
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
        let sum = 0;
        for (let i = 0; i < buf.length; i += 1) {
          const v = (buf[i] - 128) / 128;
          sum += v * v;
        }
        const rms = Math.sqrt(sum / buf.length);
        setMicLevel(Math.min(100, Math.round(rms * 320)));
        meterRafRef.current = requestAnimationFrame(tick);
      };
      meterRafRef.current = requestAnimationFrame(tick);
    } catch {
      // Ignore if AudioContext cannot start
    }
  }, []);

  const acquireStream = useCallback(
    async (mode: RecorderSourceMode): Promise<MediaStream | null> => {
      stopAllMedia();
      setErrorMsg(null);
      const wantsScreen = mode === 'screen' || mode === 'screen-mic';
      const wantsMic = mode === 'screen-mic' || mode === 'webcam-mic';

      if (!navigator.mediaDevices) {
        setErrorMsg('Media capture APIs are unavailable in this browser context.');
        return null;
      }

      try {
        let primaryStream: MediaStream;
        const extraStreams: MediaStream[] = [];

        if (wantsScreen) {
          if (!navigator.mediaDevices.getDisplayMedia) {
            setErrorMsg('Screen recording (getDisplayMedia) is not supported here.');
            return null;
          }
          primaryStream = await navigator.mediaDevices.getDisplayMedia({
            video: { frameRate: { ideal: 30 } },
            audio: true,
          });
          if (wantsMic && navigator.mediaDevices.getUserMedia) {
            try {
              const micStream = await navigator.mediaDevices.getUserMedia({
                audio: {
                  echoCancellation: true,
                  noiseSuppression: true,
                },
                video: false,
              });
              extraStreams.push(micStream);
            } catch {
              setErrorMsg(
                'Screen captured, but microphone permission was denied (continuing with screen only).',
              );
            }
          }
        } else {
          if (!navigator.mediaDevices.getUserMedia) {
            setErrorMsg('Webcam capture (getUserMedia) is not supported here.');
            return null;
          }
          primaryStream = await navigator.mediaDevices.getUserMedia({
            video: { width: { ideal: 1280 }, height: { ideal: 720 } },
            audio: wantsMic
              ? { echoCancellation: true, noiseSuppression: true }
              : false,
          });
        }

        const combinedTracks = [
          ...primaryStream.getVideoTracks(),
          ...primaryStream.getAudioTracks(),
          ...extraStreams.flatMap((s) => s.getAudioTracks()),
        ];
        const combined = new MediaStream(combinedTracks);
        activeStreamRef.current = combined;
        auxStreamsRef.current = [primaryStream, ...extraStreams];

        if (previewVideoRef.current) {
          previewVideoRef.current.srcObject = combined;
          void previewVideoRef.current.play().catch(() => {});
        }
        startMicMeter(combined);
        setPhase('preview');
        return combined;
      } catch (err) {
        const msg =
          err instanceof Error
            ? err.message
            : 'Camera or screen capture permission was declined.';
        setErrorMsg(msg);
        setPhase('idle');
        return null;
      }
    },
    [stopAllMedia, startMicMeter],
  );

  const beginMediaRecorder = useCallback(
    (stream: MediaStream) => {
      if (typeof MediaRecorder === 'undefined') {
        setErrorMsg('MediaRecorder is unavailable in this browser.');
        setPhase('idle');
        return;
      }
      chunksRef.current = [];
      const mimeType = pickSupportedRecorderMime();
      const rec = mimeType
        ? new MediaRecorder(stream, { mimeType })
        : new MediaRecorder(stream);
      recorderRef.current = rec;

      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      rec.onstop = () => {
        if (timerRef.current !== null) {
          window.clearInterval(timerRef.current);
          timerRef.current = null;
        }
        const finalType = rec.mimeType || mimeType || 'video/webm';
        const ext = finalType.includes('mp4') ? 'mp4' : 'webm';
        const blob = new Blob(chunksRef.current, { type: finalType });
        stopAllMedia();

        if (blob.size === 0) {
          setErrorMsg('Recording was empty — try capturing for at least 1 second.');
          setPhase('idle');
          return;
        }

        setPhase('saving');
        const tag =
          sourceMode === 'screen' || sourceMode === 'screen-mic'
            ? 'Screen'
            : 'Webcam';
        const stamp = new Date().toTimeString().slice(0, 8).replace(/:/g, '');
        const filename = `${tag}-Recording-${stamp}.${ext}`;

        void onSaveRecording(blob, filename).then((asset) => {
          if (asset) {
            setSavedAsset(asset);
            setAddedToTimeline(false);
            setPhase('saved');
          } else {
            setErrorMsg('Could not decode recorded clip.');
            setPhase('idle');
          }
        });
      };

      // Handle native browser "Stop sharing" banner click
      stream.getVideoTracks().forEach((track) => {
        track.onended = () => {
          if (recorderRef.current && recorderRef.current.state !== 'inactive') {
            recorderRef.current.stop();
          }
        };
      });

      rec.start(250);
      setElapsedSec(0);
      setPhase('recording');
      timerRef.current = window.setInterval(() => {
        setElapsedSec((s) => s + 1);
      }, 1000);
    },
    [onSaveRecording, sourceMode, stopAllMedia],
  );

  const handleStartRecording = async () => {
    setSavedAsset(null);
    setAddedToTimeline(false);
    let stream = activeStreamRef.current;
    if (!stream || stream.getTracks().every((t) => t.readyState === 'ended')) {
      stream = await acquireStream(sourceMode);
    }
    if (!stream) return;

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
          if (activeStreamRef.current) {
            beginMediaRecorder(activeStreamRef.current);
          }
        } else {
          setCountdownVal(left);
        }
      }, 1000);
    } else {
      beginMediaRecorder(stream);
    }
  };

  const handlePauseResume = () => {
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
        setElapsedSec((s) => s + 1);
      }, 1000);
      setPhase('recording');
    }
  };

  const handleStopRecording = () => {
    if (countdownTimerRef.current !== null) {
      window.clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
      setCountdownVal(null);
      setPhase('preview');
      return;
    }
    const rec = recorderRef.current;
    if (rec && rec.state !== 'inactive') {
      rec.stop();
    }
  };

  const handleClose = () => {
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    stopAllMedia();
    setPhase('idle');
    setErrorMsg(null);
    onClose();
  };

  if (!open) return null;

  const isActiveRec = phase === 'recording' || phase === 'paused';

  return (
    <div
      id="cut-recorder-modal"
      className="cut-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Screen and Webcam Recorder"
      onClick={handleClose}
    >
      <div
        className="cut-modal-card cut-recorder-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="cut-modal-head">
          <span
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 7,
              fontWeight: 700,
            }}
          >
            <Video size={15} color="#ef4444" />
            <span>Screen &amp; Webcam Recorder</span>
            {isActiveRec && (
              <span className="cut-rec-live-pill mono">
                <span className="cut-rec-dot" />
                {phase === 'paused' ? 'PAUSED' : 'REC'} {fmtRecClock(elapsedSec)}
              </span>
            )}
          </span>
          <button
            id="cut-recorder-close-btn"
            type="button"
            className="cut-micro-btn"
            aria-label="Close recorder"
            onClick={handleClose}
          >
            <X size={13} />
          </button>
        </div>

        {/* Source Mode Selector */}
        <div className="cut-rec-source-row" role="radiogroup" aria-label="Capture source">
          {(
            [
              ['screen', 'Screen', Monitor],
              ['webcam', 'Webcam', Camera],
              ['screen-mic', 'Screen + Mic', Monitor],
              ['webcam-mic', 'Webcam + Mic', Camera],
            ] as const
          ).map(([id, label, Icon]) => {
            const hasMic = id.endsWith('-mic');
            return (
              <button
                key={id}
                id={`cut-rec-source-${id}`}
                type="button"
                role="radio"
                aria-checked={sourceMode === id}
                className={`cut-rec-source-btn ${sourceMode === id ? 'active' : ''}`}
                disabled={isActiveRec || phase === 'countdown'}
                onClick={() => {
                  setSourceMode(id);
                  setErrorMsg(null);
                  if (phase === 'preview') {
                    void acquireStream(id);
                  }
                }}
              >
                <Icon size={13} />
                {hasMic && <Mic size={11} />}
                <span>{label}</span>
              </button>
            );
          })}
        </div>

        {/* Live Preview Stage / Saved Take Playback */}
        <div className="cut-rec-stage">
          {phase === 'saved' && savedAsset ? (
            <video
              id="cut-rec-saved-video"
              src={savedAsset.url}
              controls
              className="cut-rec-video"
            />
          ) : (
            <video
              ref={previewVideoRef}
              muted
              autoPlay
              playsInline
              className="cut-rec-video"
            />
          )}

          {phase === 'idle' && (
            <div className="cut-rec-empty-overlay">
              <Video size={26} style={{ opacity: 0.6 }} />
              <strong>100% Client-Side Capture</strong>
              <span>
                Select Screen or Webcam above, then click{' '}
                <strong>Preview Source</strong> or <strong>Start Recording</strong>.
              </span>
            </div>
          )}

          {phase === 'countdown' && countdownVal !== null && (
            <div className="cut-rec-countdown-overlay" aria-live="assertive">
              <span className="cut-rec-countdown-num mono">{countdownVal}</span>
            </div>
          )}

          {phase === 'saving' && (
            <div className="cut-rec-empty-overlay">
              <strong>Saving recording to Media Library…</strong>
            </div>
          )}
        </div>

        {/* Mic Meter + Countdown Option Row */}
        <div className="cut-rec-meta-row">
          <label className="cut-rec-toggle">
            <input
              id="cut-rec-countdown-toggle"
              type="checkbox"
              checked={useCountdown}
              disabled={isActiveRec || phase === 'countdown'}
              onChange={(e) => setUseCountdown(e.target.checked)}
            />
            <Timer size={12} />
            <span>3s countdown</span>
          </label>

          <div className="cut-rec-meter-wrap" title="Microphone input level">
            <Mic size={11} style={{ opacity: 0.7 }} />
            <div className="cut-rec-meter-bar">
              <div
                className="cut-rec-meter-fill"
                style={{ width: `${micLevel}%` }}
              />
            </div>
          </div>

          <span className="mono" style={{ fontSize: '0.7rem', opacity: 0.75 }}>
            {fmtRecClock(elapsedSec)}
          </span>
        </div>

        {errorMsg && (
          <div className="cut-rec-error" role="alert">
            {errorMsg}
          </div>
        )}

        {/* Saved Take Banner + Add to Timeline CTA */}
        {phase === 'saved' && savedAsset && (
          <div className="cut-rec-saved-bar">
            <div className="cut-rec-saved-info">
              <CheckCircle2 size={14} color="#22c55e" />
              <span>
                Saved <strong>{savedAsset.name}</strong> directly to Media Library.
              </span>
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button
                id="cut-rec-add-timeline-btn"
                type="button"
                className="cut-nle-btn primary"
                disabled={addedToTimeline}
                onClick={() => {
                  onAddRecordedAssetToTimeline(savedAsset);
                  setAddedToTimeline(true);
                }}
              >
                <Plus size={13} />
                {addedToTimeline ? 'Added to V1' : 'Add to Timeline'}
              </button>
              <button
                id="cut-rec-new-take-btn"
                type="button"
                className="cut-nle-btn"
                onClick={() => {
                  setSavedAsset(null);
                  setAddedToTimeline(false);
                  setElapsedSec(0);
                  setPhase('idle');
                }}
              >
                <RotateCcw size={12} /> Record Another
              </button>
            </div>
          </div>
        )}

        {/* Bottom Controls */}
        <div className="cut-rec-footer">
          {!isActiveRec && phase !== 'countdown' && phase !== 'saving' && (
            <>
              <button
                id="cut-rec-preview-btn"
                type="button"
                className="cut-nle-btn"
                onClick={() => void acquireStream(sourceMode)}
              >
                Preview Source
              </button>
              <button
                id="cut-rec-start-btn"
                type="button"
                className="cut-nle-btn rec-danger"
                onClick={() => void handleStartRecording()}
              >
                <Circle size={12} fill="currentColor" />
                Start Recording
              </button>
            </>
          )}

          {phase === 'countdown' && (
            <button
              id="cut-rec-cancel-countdown-btn"
              type="button"
              className="cut-nle-btn"
              onClick={handleStopRecording}
            >
              Cancel Countdown
            </button>
          )}

          {isActiveRec && (
            <>
              <button
                id="cut-rec-pause-btn"
                type="button"
                className="cut-nle-btn"
                onClick={handlePauseResume}
              >
                {phase === 'paused' ? <Play size={13} /> : <Pause size={13} />}
                {phase === 'paused' ? 'Resume' : 'Pause'}
              </button>
              <button
                id="cut-rec-stop-btn"
                type="button"
                className="cut-nle-btn rec-danger"
                onClick={handleStopRecording}
              >
                <Square size={12} fill="currentColor" />
                Stop &amp; Save to Media
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

export default RecorderModal;

