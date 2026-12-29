import { useEffect, useRef, useState } from 'react';
import {
  Box,
  CheckCircle2,
  Download,
  Film,
  FolderOpen,
  HardDrive,
  Image as ImageIcon,
  LayoutTemplate,
  Loader2,
  RotateCcw,
  RotateCw,
  Save,
  Share2,
  Sparkles,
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
  TurntableAspectPreset,
  TurntableBackgroundMode,
  TurntableDirection,
  VideoExportOptions,
  VideoExportResult,
} from './types';
import {
  canEncodeMp4WithWebCodecs,
  deleteStageSnapshot,
  listStageSnapshots,
  triggerBlobDownload,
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
    callbacks: {
      onStatus: (msg: string) => void;
      onProgress: (pct: number) => void;
      onFrame: (current: number, total: number) => void;
      signal: AbortSignal;
    },
  ) => Promise<VideoExportResult | null>;
  onExportGltf: (binary: boolean) => Promise<void>;
  onDownloadSceneJson: () => void;
  onImportSceneJson: (file: File) => void;
  onSaveSnapshot: () => Promise<void>;
  onLoadSnapshot: (id: string) => Promise<void>;
  onHandoff: (target: 'design' | 'photo' | 'cut-still' | 'cut-video' | 'drive') => Promise<void>;
  onPostToShowcase: (result: VideoExportResult) => Promise<void>;
}

const TURNTABLE_ASPECTS: { id: TurntableAspectPreset; label: string; dims: string }[] = [
  { id: '1:1', label: '1:1', dims: '1080×1080' },
  { id: '9:16', label: '9:16', dims: '1080×1920' },
  { id: '16:9', label: '16:9', dims: '1920×1080' },
];

const TURNTABLE_DURATIONS = [3, 5, 8] as const;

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
  onPostToShowcase,
}: RenderExportModalProps) {
  const [tab, setTab] = useState<ExportModalTab>('still');
  const [resolution, setResolution] = useState<StillResolution>('2K');
  const [format, setFormat] = useState<StillFormat>('png');
  const [quality, setQuality] = useState(0.92);
  const [transparent, setTransparent] = useState(
    sceneState.environment.backgroundType === 'transparent',
  );
  const [aspectRatio, setAspectRatio] = useState<AspectRatioPreset>(sceneState.aspectRatio);

  // Turntable video export state
  const [videoFormat, setVideoFormat] = useState<'webm' | 'mp4'>('webm');
  const [mp4Supported, setMp4Supported] = useState<boolean | null>(null);
  const [turntableDur, setTurntableDur] = useState<3 | 5 | 8>(3);
  const [turntableFps, setTurntableFps] = useState<30 | 60>(30);
  const [turntableAspect, setTurntableAspect] = useState<TurntableAspectPreset>('1:1');
  const [turntableBgMode, setTurntableBgMode] = useState<TurntableBackgroundMode>('studio-dark');
  const [turntableBgColor, setTurntableBgColor] = useState<string>('#14171f');
  const [turntableDir, setTurntableDir] = useState<TurntableDirection>('cw');
  const [isDesktop, setIsDesktop] = useState<boolean>(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 768 : true,
  );

  const [busy, setBusy] = useState(false);
  const [showcaseBusy, setShowcaseBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState('');
  const [progress, setProgress] = useState(0);
  const [frameProgress, setFrameProgress] = useState<{ current: number; total: number } | null>(null);
  const [exportResult, setExportResult] = useState<VideoExportResult | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [snapshots, setSnapshots] = useState<StageSceneSnapshotMeta[]>([]);
  const abortControllerRef = useRef<AbortController | null>(null);

  const slugName = (projectName.trim() || 'stage-turntable')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-');

  useEffect(() => {
    const onResize = () => {
      const desktop = window.innerWidth >= 768;
      setIsDesktop(desktop);
      if (!desktop) setTurntableFps(30);
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    if (!open) return;
    setTransparent(sceneState.environment.backgroundType === 'transparent');
    setAspectRatio(sceneState.aspectRatio);
    void listStageSnapshots().then(setSnapshots);
    void canEncodeMp4WithWebCodecs(1080, 1080).then(setMp4Supported);
  }, [open, sceneState.aspectRatio, sceneState.environment.backgroundType]);

  // Manage object URL for exported turntable preview
  useEffect(() => {
    if (!exportResult) {
      setPreviewUrl(null);
      return;
    }
    const url = URL.createObjectURL(exportResult.blob);
    setPreviewUrl(url);
    return () => URL.revokeObjectURL(url);
  }, [exportResult]);

  if (!open) return null;

  const canNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  const runStill = async () => {
    setBusy(true);
    setStatusMsg(`Rendering ${resolution} ${format.toUpperCase()} offscreen…`);
    setProgress(50);
    setFrameProgress(null);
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

  const runTurntable = async () => {
    const controller = new AbortController();
    abortControllerRef.current = controller;
    setBusy(true);
    setExportResult(null);
    setProgress(2);
    const totalFrames = turntableDur * turntableFps;
    setFrameProgress({ current: 0, total: totalFrames });
    setStatusMsg('Preparing 360° turntable render…');

    try {
      const result = await onRenderVideo(
        {
          format: videoFormat,
          fps: isDesktop ? turntableFps : 30,
          duration: turntableDur,
          resolution: '1080p',
          aspectRatio: turntableAspect,
          turntable: {
            aspect: turntableAspect,
            backgroundMode: turntableBgMode,
            backgroundColor: turntableBgColor,
            direction: turntableDir,
          },
        },
        {
          onStatus: (m) => setStatusMsg(m),
          onProgress: (p) => setProgress(p),
          onFrame: (current, total) => setFrameProgress({ current, total }),
          signal: controller.signal,
        },
      );
      if (result) {
        setExportResult(result);
        setProgress(100);
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        setStatusMsg('Turntable export canceled. Camera restored.');
        setProgress(0);
      } else {
        setStatusMsg(err instanceof Error ? err.message : 'Turntable export failed.');
      }
    } finally {
      abortControllerRef.current = null;
      setBusy(false);
    }
  };

  const handleCancelExport = () => {
    abortControllerRef.current?.abort();
  };

  const handleDownloadTurntable = () => {
    if (!exportResult) return;
    const ext = exportResult.actualFormat;
    triggerBlobDownload(exportResult.blob, `${slugName}-turntable-${exportResult.width}x${exportResult.height}.${ext}`);
  };

  const handleShareTurntable = async () => {
    if (!exportResult || !canNativeShare) return;
    const ext = exportResult.actualFormat;
    const file = new File(
      [exportResult.blob],
      `${slugName}-turntable.${ext}`,
      { type: exportResult.mimeType || (ext === 'mp4' ? 'video/mp4' : 'video/webm') },
    );
    try {
      if (navigator.canShare && !navigator.canShare({ files: [file] })) {
        handleDownloadTurntable();
        return;
      }
      await navigator.share({
        title: `${projectName} · 360° Turntable`,
        files: [file],
      });
    } catch {
      // User dismissed share sheet
    }
  };

  const handlePostShowcase = async () => {
    if (!exportResult) return;
    setShowcaseBusy(true);
    try {
      await onPostToShowcase(exportResult);
      setStatusMsg('Posted turntable to Gleedwave Showcase!');
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : 'Could not post to Showcase.');
    } finally {
      setShowcaseBusy(false);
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
      <div className="stage-modal-card stage-export-sheet">
        <div className="stage-sheet-grabber" aria-hidden="true" />
        <div className="stage-modal-head">
          <div>
            <h2>Render &amp; Export Studio</h2>
            <p className="stage-modal-sub">
              {projectName} · 100% client-side WebGL + WebCodecs / MediaRecorder (zero server GPU)
            </p>
          </div>
          <button
            id="stage-modal-close-btn"
            type="button"
            className="stage-mini-icon-btn stage-touch-target"
            onClick={onClose}
            disabled={busy}
            aria-label="Close render modal"
          >
            <X size={16} />
          </button>
        </div>

        <div className="stage-modal-tabs" role="tablist">
          <button
            id="stage-export-tab-still"
            type="button"
            role="tab"
            aria-selected={tab === 'still'}
            className={`stage-modal-tab ${tab === 'still' ? 'active' : ''}`}
            onClick={() => setTab('still')}
          >
            <ImageIcon size={14} /> Still Frame
          </button>
          <button
            id="stage-export-tab-video"
            type="button"
            role="tab"
            aria-selected={tab === 'video'}
            className={`stage-modal-tab ${tab === 'video' ? 'active' : ''}`}
            onClick={() => setTab('video')}
          >
            <Film size={14} /> Turntable Export
          </button>
          <button
            id="stage-export-tab-scene"
            type="button"
            role="tab"
            aria-selected={tab === 'scene'}
            className={`stage-modal-tab ${tab === 'scene' ? 'active' : ''}`}
            onClick={() => setTab('scene')}
          >
            <Box size={14} /> 3D GLB &amp; Scene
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
                className="btn btn-accent stage-touch-target"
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
              <div className="stage-modal-row-2">
                <div className="stage-modal-field">
                  <label>Format</label>
                  <div className="stage-pill-group">
                    <button
                      id="stage-turntable-fmt-webm"
                      type="button"
                      disabled={busy}
                      className={`btn btn-sm stage-touch-btn ${videoFormat === 'webm' ? 'btn-active' : ''}`}
                      onClick={() => setVideoFormat('webm')}
                    >
                      WebM (VP9/VP8)
                    </button>
                    <button
                      id="stage-turntable-fmt-mp4"
                      type="button"
                      disabled={busy}
                      className={`btn btn-sm stage-touch-btn ${videoFormat === 'mp4' ? 'btn-active' : ''}`}
                      onClick={() => setVideoFormat('mp4')}
                    >
                      MP4 (WebCodecs)
                    </button>
                  </div>
                  {videoFormat === 'mp4' && mp4Supported === false && (
                    <span className="stage-format-hint">
                      Browser lacks H.264 WebCodecs — will automatically fall back to WebM.
                    </span>
                  )}
                </div>

                <div className="stage-modal-field">
                  <label>Direction</label>
                  <div className="stage-pill-group">
                    <button
                      id="stage-turntable-dir-cw"
                      type="button"
                      disabled={busy}
                      className={`btn btn-sm stage-touch-btn ${turntableDir === 'cw' ? 'btn-active' : ''}`}
                      onClick={() => setTurntableDir('cw')}
                    >
                      <RotateCw size={12} /> Clockwise
                    </button>
                    <button
                      id="stage-turntable-dir-ccw"
                      type="button"
                      disabled={busy}
                      className={`btn btn-sm stage-touch-btn ${turntableDir === 'ccw' ? 'btn-active' : ''}`}
                      onClick={() => setTurntableDir('ccw')}
                    >
                      <RotateCcw size={12} /> Counter-CW
                    </button>
                  </div>
                </div>
              </div>

              <div className="stage-modal-row-2">
                <div className="stage-modal-field">
                  <label>Duration (360° Seamless Loop)</label>
                  <div className="stage-pill-group">
                    {TURNTABLE_DURATIONS.map((sec) => (
                      <button
                        key={sec}
                        id={`stage-turntable-dur-${sec}`}
                        type="button"
                        disabled={busy}
                        className={`btn btn-sm stage-touch-btn mono ${turntableDur === sec ? 'btn-active' : ''}`}
                        onClick={() => setTurntableDur(sec)}
                      >
                        {sec}s
                      </button>
                    ))}
                  </div>
                </div>

                <div className="stage-modal-field">
                  <label>Frame Rate</label>
                  <div className="stage-pill-group">
                    <button
                      id="stage-turntable-fps-30"
                      type="button"
                      disabled={busy}
                      className={`btn btn-sm stage-touch-btn mono ${turntableFps === 30 ? 'btn-active' : ''}`}
                      onClick={() => setTurntableFps(30)}
                    >
                      30 fps
                    </button>
                    {isDesktop && (
                      <button
                        id="stage-turntable-fps-60"
                        type="button"
                        disabled={busy}
                        className={`btn btn-sm stage-touch-btn mono ${turntableFps === 60 ? 'btn-active' : ''}`}
                        onClick={() => setTurntableFps(60)}
                      >
                        60 fps
                      </button>
                    )}
                  </div>
                </div>
              </div>

              <div className="stage-modal-field">
                <label>Resolution &amp; Aspect Ratio</label>
                <div className="stage-pill-group">
                  {TURNTABLE_ASPECTS.map((preset) => (
                    <button
                      key={preset.id}
                      id={`stage-turntable-aspect-${preset.id.replace(':', 'x')}`}
                      type="button"
                      disabled={busy}
                      className={`btn btn-sm stage-touch-btn ${turntableAspect === preset.id ? 'btn-active' : ''}`}
                      onClick={() => setTurntableAspect(preset.id)}
                    >
                      <strong>{preset.label}</strong>
                      <span className="mono" style={{ opacity: 0.72, fontSize: '0.66rem' }}>
                        {preset.dims}
                      </span>
                    </button>
                  ))}
                </div>
              </div>

              <div className="stage-modal-field">
                <label>Background</label>
                <div className="stage-pill-group">
                  <button
                    id="stage-turntable-bg-dark"
                    type="button"
                    disabled={busy}
                    className={`btn btn-sm stage-touch-btn ${turntableBgMode === 'studio-dark' ? 'btn-active' : ''}`}
                    onClick={() => setTurntableBgMode('studio-dark')}
                  >
                    Studio Dark
                  </button>
                  <button
                    id="stage-turntable-bg-transparent"
                    type="button"
                    disabled={busy}
                    className={`btn btn-sm stage-touch-btn ${turntableBgMode === 'transparent' ? 'btn-active' : ''}`}
                    onClick={() => setTurntableBgMode('transparent')}
                  >
                    Transparent (WebM α)
                  </button>
                  <button
                    id="stage-turntable-bg-solid"
                    type="button"
                    disabled={busy}
                    className={`btn btn-sm stage-touch-btn ${turntableBgMode === 'solid' ? 'btn-active' : ''}`}
                    onClick={() => setTurntableBgMode('solid')}
                  >
                    Solid Color
                  </button>
                  {turntableBgMode === 'solid' && (
                    <label className="stage-color-chip-wrap" title="Pick solid background color">
                      <input
                        id="stage-turntable-bg-color"
                        type="color"
                        value={turntableBgColor}
                        disabled={busy}
                        onChange={(e) => setTurntableBgColor(e.target.value)}
                      />
                      <span className="mono">{turntableBgColor}</span>
                    </label>
                  )}
                </div>
              </div>

              <div className="stage-turntable-actions-row">
                <button
                  id="stage-trigger-video-export-btn"
                  type="button"
                  className="btn btn-accent stage-touch-target"
                  style={{ flex: 1 }}
                  disabled={busy}
                  onClick={() => void runTurntable()}
                >
                  {busy ? <Loader2 size={14} className="spin" /> : <Film size={14} />}
                  Render {turntableDur}s 360° Turntable ({videoFormat.toUpperCase()} · {turntableAspect})
                </button>
                {busy && (
                  <button
                    id="stage-turntable-cancel-btn"
                    type="button"
                    className="btn btn-sm stage-touch-target stage-cancel-btn"
                    onClick={handleCancelExport}
                  >
                    Cancel
                  </button>
                )}
              </div>

              {exportResult && previewUrl && !busy && (
                <div className="stage-turntable-result-card" data-testid="stage-turntable-result">
                  <div className="stage-turntable-result-head">
                    <span className="stage-turntable-ready-pill">
                      <CheckCircle2 size={14} /> Turntable Ready
                    </span>
                    <span className="mono stage-turntable-meta">
                      {exportResult.actualFormat.toUpperCase()} · {exportResult.width}×{exportResult.height} ·{' '}
                      {exportResult.duration}s @ {exportResult.fps}fps ·{' '}
                      {(exportResult.blob.size / (1024 * 1024) >= 0.1
                        ? `${(exportResult.blob.size / (1024 * 1024)).toFixed(2)} MB`
                        : `${Math.max(1, Math.round(exportResult.blob.size / 1024))} KB`)}
                    </span>
                  </div>

                  {exportResult.fallbackNote && (
                    <div className="stage-format-fallback-note" role="status">
                      {exportResult.fallbackNote}
                    </div>
                  )}

                  <video
                    className="stage-turntable-preview"
                    src={previewUrl}
                    autoPlay
                    loop
                    muted
                    playsInline
                    controls
                  />

                  <div className="stage-pill-group stage-turntable-post-actions">
                    <button
                      id="stage-turntable-download-btn"
                      type="button"
                      className="btn btn-sm btn-accent stage-touch-btn"
                      onClick={handleDownloadTurntable}
                    >
                      <Download size={13} /> Download .{exportResult.actualFormat}
                    </button>
                    <button
                      id="stage-turntable-send-cut-btn"
                      type="button"
                      className="btn btn-sm stage-touch-btn"
                      onClick={() => void onHandoff('cut-video')}
                    >
                      <Film size={13} /> Send to /cut
                    </button>
                    <button
                      id="stage-turntable-post-showcase-btn"
                      type="button"
                      className="btn btn-sm stage-touch-btn"
                      disabled={showcaseBusy}
                      onClick={() => void handlePostShowcase()}
                    >
                      {showcaseBusy ? <Loader2 size={13} className="spin" /> : <Sparkles size={13} />}
                      Post to Showcase
                    </button>
                    {canNativeShare && (
                      <button
                        id="stage-turntable-share-btn"
                        type="button"
                        className="btn btn-sm stage-touch-btn"
                        onClick={() => void handleShareTurntable()}
                      >
                        <Share2 size={13} /> Share
                      </button>
                    )}
                  </div>
                </div>
              )}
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
                    className="btn btn-sm stage-touch-btn"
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
                    className="btn btn-sm stage-touch-btn"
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
                    className="btn btn-sm stage-touch-btn"
                    onClick={onDownloadSceneJson}
                  >
                    <Download size={13} /> Download Scene .JSON
                  </button>
                  <label className="btn btn-sm stage-touch-btn" style={{ cursor: 'pointer' }}>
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
                    className="btn btn-sm btn-active stage-touch-btn"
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
            <div className="stage-modal-progress" role="status">
              <div className="stage-progress-track">
                <div className="stage-progress-fill" style={{ width: `${progress}%` }} />
              </div>
              <div className="stage-progress-meta-row mono">
                <span>{statusMsg}</span>
                {frameProgress && (
                  <span>
                    Frame {frameProgress.current}/{frameProgress.total} ({progress}%)
                  </span>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Cross-Suite Studio Handoff Footer */}
        <div className="stage-modal-handoff-footer">
          <span className="stage-handoff-label">Send Render to Studio:</span>
          <div className="stage-pill-group">
            <button
              type="button"
              className="btn btn-sm stage-touch-btn"
              disabled={busy}
              onClick={() => void onHandoff('design')}
            >
              <LayoutTemplate size={12} /> Design
            </button>
            <button
              type="button"
              className="btn btn-sm stage-touch-btn"
              disabled={busy}
              onClick={() => void onHandoff('photo')}
            >
              <ImageIcon size={12} /> Photo
            </button>
            <button
              type="button"
              className="btn btn-sm stage-touch-btn"
              disabled={busy}
              onClick={() => void onHandoff(lastVideoBlob ? 'cut-video' : 'cut-still')}
            >
              <Film size={12} /> Cut {lastVideoBlob ? '(Clip)' : '(Still)'}
            </button>
            <button
              type="button"
              className="btn btn-sm stage-touch-btn"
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
