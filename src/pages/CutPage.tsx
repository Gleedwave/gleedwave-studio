import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import {
  Upload,
  Play,
  Pause,
  Scissors,
  Film,
  ShieldCheck,
  ShieldAlert,
  Download,
} from 'lucide-react';

function fmtTimecode(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00.0';
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60);
  const d = Math.floor((sec % 1) * 10);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${d}`;
}

export default function CutPage() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [videoUrl, setVideoUrl] = useState<string | null>(null);
  const [clipName, setClipName] = useState('No clip loaded');
  const [duration, setDuration] = useState(30);
  const [currentTime, setCurrentTime] = useState(0);
  const [trimIn, setTrimIn] = useState(3);
  const [trimOut, setTrimOut] = useState(21);
  const [isPlaying, setIsPlaying] = useState(false);
  const [preset, setPreset] = useState('mp4-h264');
  const [exportMessage, setExportMessage] = useState<string | null>(null);

  const isolated =
    typeof window !== 'undefined' && Boolean(window.crossOriginIsolated);

  useEffect(() => {
    return () => {
      if (videoUrl) URL.revokeObjectURL(videoUrl);
    };
  }, [videoUrl]);

  const handleLoadVideo = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (videoUrl) URL.revokeObjectURL(videoUrl);
    const url = URL.createObjectURL(file);
    setVideoUrl(url);
    setClipName(file.name);
    setIsPlaying(false);
    setExportMessage(null);
  };

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      if (video.currentTime < trimIn || video.currentTime >= trimOut) {
        video.currentTime = trimIn;
      }
      void video.play();
    } else {
      video.pause();
    }
  };

  const handleStageFfmpegExport = () => {
    const cmd = `ffmpeg -ss ${trimIn.toFixed(2)} -to ${trimOut.toFixed(2)} -i "${clipName}" -c copy output.${preset === 'webm-vp9' ? 'webm' : 'mp4'}`;
    setExportMessage(`Prepared ffmpeg.wasm pipeline: ${cmd}`);
  };

  const inPct = Math.min(96, Math.max(0, (trimIn / Math.max(duration, 0.1)) * 100));
  const outPct = Math.min(100, Math.max(inPct + 2, (trimOut / Math.max(duration, 0.1)) * 100));
  const playheadPct = Math.min(100, Math.max(0, (currentTime / Math.max(duration, 0.1)) * 100));

  return (
    <div className="workspace-page">
      <div className="glass-toolbar">
        <div className="toolbar-left">
          <div className="page-title-group">
            <h1 className="page-h1">Gleedwave Cut</h1>
            <span className="page-subtitle">Video Timeline Shell</span>
          </div>
          <span className="chip chip-shell">OpenCut · ffmpeg.wasm ready</span>
        </div>

        <div className="toolbar-right">
          <input
            ref={fileInputRef}
            id="cut-file-input"
            type="file"
            accept="video/*"
            onChange={handleLoadVideo}
            style={{ display: 'none' }}
          />
          <button
            id="cut-import-btn"
            type="button"
            className="btn btn-sm"
            onClick={() => fileInputRef.current?.click()}
          >
            <Upload size={14} /> Import Local Video
          </button>
          <button
            id="cut-export-btn"
            type="button"
            className="btn btn-sm btn-accent"
            onClick={handleStageFfmpegExport}
          >
            <Download size={14} /> Prepare Trim Export
          </button>
        </div>
      </div>

      <div className="workspace-body">
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', minWidth: 0 }}>
          <div className="preview-stage-card">
            {videoUrl ? (
              <video
                ref={videoRef}
                src={videoUrl}
                onLoadedMetadata={(e) => {
                  const dur = e.currentTarget.duration || 30;
                  setDuration(dur);
                  setTrimIn(0);
                  setTrimOut(Number(dur.toFixed(1)));
                  setCurrentTime(0);
                }}
                onTimeUpdate={(e) => {
                  const t = e.currentTarget.currentTime;
                  setCurrentTime(t);
                  if (t >= trimOut && !e.currentTarget.paused) {
                    e.currentTarget.pause();
                  }
                }}
                onPlay={() => setIsPlaying(true)}
                onPause={() => setIsPlaying(false)}
                style={{
                  maxWidth: '100%',
                  maxHeight: '100%',
                  borderRadius: 14,
                  background: '#0f172a',
                  boxShadow: '0 20px 44px -20px rgba(15, 23, 42, 0.35)',
                }}
              />
            ) : (
              <div
                className="glass-panel"
                style={{
                  padding: '32px 28px',
                  maxWidth: 460,
                  textAlign: 'center',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  gap: 12,
                }}
              >
                <div className="tool-icon-box" style={{ width: 48, height: 48 }}>
                  <Film size={22} color="#0284c7" />
                </div>
                <div style={{ fontWeight: 700, fontSize: '1rem' }}>
                  Drop or import a local video to preview
                </div>
                <div style={{ fontSize: '0.84rem', color: '#64748b', lineHeight: 1.55 }}>
                  Structured for OpenCut + <code>@ffmpeg/ffmpeg</code> client-side
                  trimming. Nothing leaves your browser.
                </div>
                <button
                  type="button"
                  className="btn btn-primary btn-sm"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Upload size={14} /> Choose Video File
                </button>
              </div>
            )}
          </div>

          <div className="timeline-dock">
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
                flexWrap: 'wrap',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <button
                  type="button"
                  className="btn btn-sm btn-primary"
                  onClick={togglePlay}
                  disabled={!videoUrl}
                >
                  {isPlaying ? <Pause size={13} /> : <Play size={13} />}
                  {isPlaying ? 'Pause' : 'Play Trim'}
                </button>
                <span className="chip mono">
                  {fmtTimecode(currentTime)} / {fmtTimecode(duration)}
                </span>
              </div>

              <span className="chip mono">
                <Scissors size={12} /> In {fmtTimecode(trimIn)} → Out {fmtTimecode(trimOut)}
              </span>
            </div>

            <div className="timeline-track">
              <div className="track-label">V1 · Video</div>
              <div className="track-lane">
                <div
                  className="track-clip"
                  style={{ left: `${inPct}%`, width: `${outPct - inPct}%` }}
                >
                  {clipName}
                </div>
                <div
                  style={{
                    position: 'absolute',
                    top: 0,
                    bottom: 0,
                    left: `${playheadPct}%`,
                    width: 2,
                    background: '#0f172a',
                  }}
                />
              </div>
            </div>

            <div className="timeline-track">
              <div className="track-label">A1 · Audio</div>
              <div className="track-lane">
                <div
                  className="track-clip"
                  style={{
                    left: `${inPct}%`,
                    width: `${outPct - inPct}%`,
                    background: 'rgba(13, 148, 136, 0.14)',
                    borderColor: 'rgba(13, 148, 136, 0.34)',
                    color: '#0f766e',
                  }}
                >
                  Stereo Mixdown (Linked)
                </div>
              </div>
            </div>

            <div className="timeline-track">
              <div className="track-label">T1 · Overlay</div>
              <div className="track-lane">
                <div
                  className="track-clip"
                  style={{
                    left: `${Math.min(75, inPct + 6)}%`,
                    width: '18%',
                    background: 'rgba(79, 70, 229, 0.1)',
                    borderColor: 'rgba(79, 70, 229, 0.25)',
                    color: '#4338ca',
                  }}
                >
                  Title Card
                </div>
              </div>
            </div>
          </div>
        </div>

        <aside className="inspector-panel" aria-label="Cut timeline inspector">
          <section className="inspector-section">
            <h2 className="inspector-title">Trim Range</h2>
            <label className="control-row">
              <span className="control-label-row">
                <span>In Point</span>
                <span className="mono">{fmtTimecode(trimIn)}</span>
              </span>
              <input
                type="range"
                min={0}
                max={Math.max(0.5, duration - 0.5)}
                step={0.1}
                value={trimIn}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setTrimIn(Math.min(val, trimOut - 0.5));
                }}
                className="range-input"
              />
            </label>

            <label className="control-row">
              <span className="control-label-row">
                <span>Out Point</span>
                <span className="mono">{fmtTimecode(trimOut)}</span>
              </span>
              <input
                type="range"
                min={0.5}
                max={Math.max(1, duration)}
                step={0.1}
                value={trimOut}
                onChange={(e) => {
                  const val = Number(e.target.value);
                  setTrimOut(Math.max(val, trimIn + 0.5));
                }}
                className="range-input"
              />
            </label>
          </section>

          <section className="inspector-section">
            <h2 className="inspector-title">FFmpeg.wasm Export Target</h2>
            <select
              className="select-input"
              value={preset}
              onChange={(e) => setPreset(e.target.value)}
            >
              <option value="mp4-h264">MP4 · Stream Copy (Fastest)</option>
              <option value="webm-vp9">WebM · VP9 Local Encode</option>
            </select>

            <div className="coep-callout">
              {isolated ? (
                <ShieldCheck size={16} color="#059669" style={{ flexShrink: 0, marginTop: 2 }} />
              ) : (
                <ShieldAlert size={16} color="#b45309" style={{ flexShrink: 0, marginTop: 2 }} />
              )}
              <div>
                <strong>
                  {isolated
                    ? 'Multi-threaded WASM unlocked.'
                    : 'Isolation not detected.'}
                </strong>{' '}
                Ready to attach <code>@ffmpeg/core-mt</code> worker assets in
                self-hosted storage.
              </div>
            </div>

            {exportMessage && (
              <div
                className="coep-callout mono"
                style={{ fontSize: '0.72rem', wordBreak: 'break-word' }}
              >
                {exportMessage}
              </div>
            )}
          </section>
        </aside>
      </div>
    </div>
  );
}
