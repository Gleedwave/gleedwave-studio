import { useEffect, useState } from 'react';
import {
  Box,
  Download,
  Film,
  FolderOpen,
  HardDrive,
  Image as ImageIcon,
  LayoutTemplate,
  Loader2,
  Save,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type {
  AspectRatioPreset,
  StageSceneState,
  StillFormat,
  StillRenderOptions,
  StillResolution,
  VideoExportOptions,
} from './types';
import {
  deleteStageSnapshot,
  listStageSnapshots,
  type StageSceneSnapshotMeta,
} from './stageIo';

type ExportModalTab = 'still' | 'video' | 'scene';

interface RenderExportModalProps {
  open: boolean;
  onClose: () => void;
  projectName: string;
  sceneState: StageSceneState;
  lastVideoBlob: Blob | null;
  onRenderStill: (options: StillRenderOptions) => Promise<void>;
  onRenderVideo: (
    options: VideoExportOptions,
    callbacks: { onStatus: (msg: string) => void; onProgress: (pct: number) => void },
  ) => Promise<void>;
  onExportGltf: (binary: boolean) => Promise<void>;
  onDownloadSceneJson: () => void;
  onImportSceneJson: (file: File) => void;
  onSaveSnapshot: () => Promise<void>;
  onLoadSnapshot: (id: string) => Promise<void>;
  onHandoff: (target: 'design' | 'photo' | 'cut-still' | 'cut-video' | 'drive') => Promise<void>;
}

export function RenderExportModal({
  open,
  onClose,
  projectName,
  sceneState,
  lastVideoBlob,
  onRenderStill,
  onRenderVideo,
  onExportGltf,
  onDownloadSceneJson,
  onImportSceneJson,
  onSaveSnapshot,
  onLoadSnapshot,
  onHandoff,
}: RenderExportModalProps) {
  const [tab, setTab] = useState<ExportModalTab>('still');
  const [resolution, setResolution] = useState<StillResolution>('2K');
  const [format, setFormat] = useState<StillFormat>('png');
  const [quality, setQuality] = useState(0.92);
  const [transparent, setTransparent] = useState(
    sceneState.environment.backgroundType === 'transparent',
  );
  const [aspectRatio, setAspectRatio] = useState<AspectRatioPreset>(sceneState.aspectRatio);

  const [videoFormat, setVideoFormat] = useState<'webm' | 'mp4'>('webm');
  const [videoRes, setVideoRes] = useState<'720p' | '1080p'>('1080p');
  const [videoFps, setVideoFps] = useState<24 | 30 | 60>(sceneState.animation.fps);
  const [videoDur, setVideoDur] = useState<number>(sceneState.animation.duration);

  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [progress, setProgress] = useState(0);
  const [snapshots, setSnapshots] = useState<StageSceneSnapshotMeta[]>([]);

  useEffect(() => {
    if (!open) return;
    setTransparent(sceneState.environment.backgroundType === 'transparent');
    setAspectRatio(sceneState.aspectRatio);
    setVideoFps(sceneState.animation.fps);
    setVideoDur(sceneState.animation.duration);
    void listStageSnapshots().then(setSnapshots);
  }, [open, sceneState.aspectRatio, sceneState.environment.backgroundType, sceneState.animation.fps, sceneState.animation.duration]);

  if (!open) return null;

  const runStill = async () => {
    setBusy(true);
    setStatusMsg(`Rendering ${resolution} ${format.toUpperCase()} offscreen…`);
    setProgress(50);
    try {
      await onRenderStill({
        resolution,
        format,
        quality,
        transparent: format === 'jpeg' ? false : transparent,
        aspectRatio,
      });
      setStatusMsg('Still render downloaded!');
      setProgress(100);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Still render failed.');
    } finally {
      setBusy(false);
    }
  };

  const runVideo = async () => {
    setBusy(true);
    setProgress(2);
    setStatusMsg('Starting client-side video export…');
    try {
      await onRenderVideo(
        {
          format: videoFormat,
          fps: videoFps,
          duration: videoDur,
          resolution: videoRes,
          aspectRatio,
        },
        {
          onStatus: (m) => setStatusMsg(m),
          onProgress: (p) => setProgress(p),
        },
      );
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Video export failed.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSnap = async () => {
    setBusy(true);
    try {
      await onSaveSnapshot();
      const next = await listStageSnapshots();
      setSnapshots(next);
      setStatusMsg('Snapshot saved locally (OPFS / IndexedDB).');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteSnap = async (id: string) => {
    await deleteStageSnapshot(id);
    setSnapshots(await listStageSnapshots());
  };

  return (
    <div
      className="stage-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Render and Export Studio"
      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="stage-modal-card">
        <div className="stage-modal-head">
          <div>
            <h2>Render &amp; Export Studio</h2>
            <p className="stage-modal-sub">
              {projectName} · 100% client-side WebGL + self-hosted ffmpeg.wasm (zero server GPU)
            </p>
          </div>
          <button
            id="stage-modal-close-btn"
            type="button"
            className="stage-mini-icon-btn"
            onClick={onClose}
            disabled={busy}
            aria-label="Close render modal"
          >
            <X size={16} />
          </button>
        </div>

        <div className="stage-modal-tabs">
          <button
            id="stage-export-tab-still"
            type="button"
            className={`stage-modal-tab ${tab === 'still' ? 'active' : ''}`}
            onClick={() => setTab('still')}
          >
            <ImageIcon size={14} /> Still Render (1K–4K)
          </button>
          <button
            id="stage-export-tab-video"
            type="button"
            className={`stage-modal-tab ${tab === 'video' ? 'active' : ''}`}
            onClick={() => setTab('video')}
          >
            <Film size={14} /> Video / Turntable
          </button>
          <button
            id="stage-export-tab-scene"
            type="button"
            className={`stage-modal-tab ${tab === 'scene' ? 'active' : ''}`}
            onClick={() => setTab('scene')}
          >
            <Box size={14} /> 3D GLB &amp; Scene Save
          </button>
        </div>

        <div className="stage-modal-body">
          {tab === 'still' && (
            <div className="stage-modal-grid">
              <div className="stage-modal-field">
                <label>Resolution</label>
                <div className="stage-pill-group">
                  {(['1K', '2K', '4K'] as StillResolution[]).map((res) => (
                    <button
                      key={res}
                      id={`stage-res-${res}`}
                      type="button"
                      className={`btn btn-sm ${resolution === res ? 'btn-active' : ''}`}
                      onClick={() => setResolution(res)}
                    >
                      {res}
                    </button>
                  ))}
                </div>
              </div>

              <div className="stage-modal-field">
                <label>Format</label>
                <div className="stage-pill-group">
                  {(['png', 'jpeg', 'webp'] as StillFormat[]).map((fmt) => (
                    <button
                      key={fmt}
                      id={`stage-fmt-${fmt}`}
                      type="button"
                      className={`btn btn-sm ${format === fmt ? 'btn-active' : ''}`}
                      onClick={() => setFormat(fmt)}
                    >
                      {fmt.toUpperCase()}
                    </button>
                  ))}
                </div>
              </div>

              <div className="stage-modal-field">
                <label>Aspect Ratio</label>
                <div className="stage-pill-group">
                  {(['free', '16:9', '9:16', '1:1', '4:5'] as AspectRatioPreset[]).map((ar) => (
                    <button
                      key={ar}
                      type="button"
                      className={`btn btn-sm ${aspectRatio === ar ? 'btn-active' : ''}`}
                      onClick={() => setAspectRatio(ar)}
                    >
                      {ar === 'free' ? 'Viewport' : ar}
                    </button>
                  ))}
                </div>
              </div>

              {format !== 'jpeg' && (
                <label className="stage-checkbox-row">
                  <input
                    id="stage-render-transparent-chk"
                    type="checkbox"
                    checked={transparent}
                    onChange={(e) => setTransparent(e.target.checked)}
                  />
                  <span>Transparent Background (Alpha PNG/WebP — ideal for Design/Mockups)</span>
                </label>
              )}

              {format !== 'png' && (
                <label className="stage-slider-row">
                  <span className="stage-slider-head">
                    <span>Compression Quality</span>
                    <span className="mono">{Math.round(quality * 100)}%</span>
                  </span>
                  <input
                    type="range"
                    min={0.5}
                    max={1}
                    step={0.02}
                    value={quality}
                    onChange={(e) => setQuality(Number(e.target.value))}
                    className="range-input"
                  />
                </label>
              )}

              <button
                id="stage-trigger-still-render-btn"
                type="button"
                className="btn btn-accent"
                disabled={busy}
                onClick={() => void runStill()}
              >
                {busy ? <Loader2 size={14} className="spin" /> : <Download size={14} />}
                Render &amp; Download {resolution} {format.toUpperCase()}
                {transparent && format !== 'jpeg' ? ' (Transparent)' : ''}
              </button>
            </div>
          )}

          {tab === 'video' && (
            <div className="stage-modal-grid">
              <div className="stage-modal-field">
                <label>Container / Encoder</label>
                <div className="stage-pill-group">
                  <button
                    type="button"
                    className={`btn btn-sm ${videoFormat === 'webm' ? 'btn-active' : ''}`}
                    onClick={() => setVideoFormat('webm')}
                  >
                    WebM (Fast Browser Capture)
                  </button>
                  <button
                    type="button"
                    className={`btn btn-sm ${videoFormat === 'mp4' ? 'btn-active' : ''}`}
                    onClick={() => setVideoFormat('mp4')}
                  >
                    MP4 H.264 (Chunked ffmpeg.wasm)
                  </button>
                </div>
              </div>

              <div className="stage-modal-row-2">
                <div className="stage-modal-field">
                  <label>Resolution</label>
                  <div className="stage-pill-group">
                    {(['720p', '1080p'] as const).map((r) => (
                      <button
                        key={r}
                        type="button"
                        className={`btn btn-sm ${videoRes === r ? 'btn-active' : ''}`}
                        onClick={() => setVideoRes(r)}
                      >
                        {r}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="stage-modal-field">
                  <label>FPS &amp; Duration</label>
                  <div className="stage-pill-group">
                    <select
                      className="stage-tl-select mono"
                      value={videoFps}
                      onChange={(e) => setVideoFps(Number(e.target.value) as 24 | 30 | 60)}
                    >
                      <option value={24}>24 fps</option>
                      <option value={30}>30 fps</option>
                      <option value={60}>60 fps</option>
                    </select>
                    <select
                      className="stage-tl-select mono"
                      value={videoDur}
                      onChange={(e) => setVideoDur(Number(e.target.value))}
                    >
                      {[2, 4, 6, 8, 10].map((s) => (
                        <option key={s} value={s}>
                          {s}s
                        </option>
                      ))}
                    </select>
                  </div>
                </div>
              </div>

              <p className="stage-modal-note">
                Active animation mode: <strong>{sceneState.animation.mode}</strong>. Output uses current aspect ratio ({aspectRatio === 'free' ? 'Viewport' : aspectRatio}).
              </p>

              <button
                id="stage-trigger-video-export-btn"
                type="button"
                className="btn btn-accent"
                disabled={busy}
                onClick={() => void runVideo()}
              >
                {busy ? <Loader2 size={14} className="spin" /> : <Film size={14} />}
                Render {videoDur}s {videoFormat.toUpperCase()} ({videoRes} · {videoFps}fps)
              </button>
            </div>
          )}

          {tab === 'scene' && (
            <div className="stage-modal-grid">
              <div className="stage-modal-field">
                <label>3D Geometry Export</label>
                <div className="stage-pill-group">
                  <button
                    id="stage-export-glb-btn"
                    type="button"
                    className="btn btn-sm"
                    disabled={busy}
                    onClick={() => {
                      setBusy(true);
                      setStatusMsg('Exporting binary .GLB…');
                      void onExportGltf(true)
                        .then(() => setStatusMsg('Exported .glb successfully.'))
                        .finally(() => setBusy(false));
                    }}
                  >
                    <Download size={13} /> Export .GLB (Binary)
                  </button>
                  <button
                    type="button"
                    className="btn btn-sm"
                    disabled={busy}
                    onClick={() => {
                      setBusy(true);
                      setStatusMsg('Exporting .GLTF JSON…');
                      void onExportGltf(false)
                        .then(() => setStatusMsg('Exported .gltf successfully.'))
                        .finally(() => setBusy(false));
                    }}
                  >
                    <Download size={13} /> Export .GLTF
                  </button>
                </div>
              </div>

              <div className="stage-modal-field">
                <label>Scene Project File (.json)</label>
                <div className="stage-pill-group">
                  <button
                    type="button"
                    className="btn btn-sm"
                    onClick={onDownloadSceneJson}
                  >
                    <Download size={13} /> Download Scene .JSON
                  </button>
                  <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
                    <Upload size={13} /> Load Scene .JSON
                    <input
                      type="file"
                      accept=".json,application/json"
                      style={{ display: 'none' }}
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) onImportSceneJson(f);
                        e.target.value = '';
                      }}
                    />
                  </label>
                </div>
              </div>

              <div className="stage-modal-field">
                <div className="stage-insp-row-head">
                  <label>Local Snapshots (OPFS / IndexedDB)</label>
                  <button
                    type="button"
                    className="btn btn-sm btn-active"
                    disabled={busy}
                    onClick={() => void handleSaveSnap()}
                  >
                    <Save size={12} /> Save Snapshot
                  </button>
                </div>
                <div className="stage-snapshot-list">
                  {snapshots.length === 0 ? (
                    <div className="stage-empty-hint">No saved local snapshots yet.</div>
                  ) : (
                    snapshots.map((snap) => (
                      <div key={snap.id} className="stage-snapshot-row">
                        <div>
                          <strong>{snap.name}</strong>
                          <small className="mono">
                            {snap.nodeCount} objects · {snap.storage.toUpperCase()} ·{' '}
                            {new Date(snap.savedAt).toLocaleTimeString()}
                          </small>
                        </div>
                        <div className="stage-pill-group">
                          <button
                            type="button"
                            className="btn btn-sm"
                            onClick={() => void onLoadSnapshot(snap.id)}
                          >
                            <FolderOpen size={12} /> Load
                          </button>
                          <button
                            type="button"
                            className="stage-mini-icon-btn"
                            onClick={() => void handleDeleteSnap(snap.id)}
                            title="Delete snapshot"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {(statusMsg || busy) && (
            <div className="stage-modal-progress">
              <div className="stage-progress-track">
                <div className="stage-progress-fill" style={{ width: `${progress}%` }} />
              </div>
              <span className="mono">{statusMsg}</span>
            </div>
          )}
        </div>

        {/* Cross-Suite Studio Handoff Footer */}
        <div className="stage-modal-handoff-footer">
          <span className="stage-handoff-label">Send Render to Studio:</span>
          <div className="stage-pill-group">
            <button
              type="button"
              className="btn btn-sm"
              disabled={busy}
              onClick={() => void onHandoff('design')}
            >
              <LayoutTemplate size={12} /> Design (Canvas)
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={busy}
              onClick={() => void onHandoff('photo')}
            >
              <ImageIcon size={12} /> Photo
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={busy}
              onClick={() => void onHandoff(lastVideoBlob ? 'cut-video' : 'cut-still')}
            >
              <Film size={12} /> Cut {lastVideoBlob ? '(Clip)' : '(Still)'}
            </button>
            <button
              type="button"
              className="btn btn-sm"
              disabled={busy}
              onClick={() => void onHandoff('drive')}
            >
              <HardDrive size={12} /> Drive
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
