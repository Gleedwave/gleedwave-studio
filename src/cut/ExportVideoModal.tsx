import { useMemo } from 'react';
import {
  X,
  Rocket,
  Download,
  Loader2,
  CheckCircle2,
  ShieldCheck,
  Film,
  XCircle,
  Zap,
  Cpu,
} from 'lucide-react';
import {
  ASPECT_RATIO_DIMENSIONS,
  type AspectRatioPreset,
  type DeliverQueueItem,
  type DeliverSettings,
  type ExportFormatId,
  type ExportQualityPreset,
  type ResolutionTier,
  fmtBytes,
  fmtShortTime,
} from './types';
import type { WebCodecsCapabilities } from './webCodecsPipeline';
import type { ExportProgressMetrics } from './mediaEngine';

interface ExportVideoModalProps {
  open: boolean;
  projectName: string;
  settings: DeliverSettings;
  aspectRatio: AspectRatioPreset;
  totalDuration: number;
  isolated: boolean;
  webCodecsCaps?: WebCodecsCapabilities | null;
  activeExportEngine?: 'webcodecs' | 'ffmpeg' | null;
  exportMetrics?: ExportProgressMetrics | null;
  ffmpegStatus: 'idle' | 'loading' | 'ready' | 'processing' | 'error';
  progress: number;
  etaSeconds?: number | null;
  statusMessage: string;
  latestExport: DeliverQueueItem | null;
  onClose: () => void;
  onChangeSettings: (next: DeliverSettings) => void;
  onRenderImmediate: () => void;
  onCancelRender?: () => void;
}

const RES_OPTIONS: { id: ResolutionTier; label: string; scale: number }[] = [
  { id: '720p', label: '720p HD', scale: 720 / 1080 },
  { id: '1080p', label: '1080p Full HD', scale: 1 },
  { id: '4k', label: '4K Ultra HD', scale: 2 },
];

const FPS_OPTIONS = [24, 30, 60];

const FORMAT_OPTIONS: { id: ExportFormatId; label: string; desc: string }[] = [
  { id: 'mp4', label: 'MP4', desc: 'H.264 · Universal' },
  { id: 'webm', label: 'WebM', desc: 'VP9 · Web' },
];

const QUALITY_OPTIONS: { id: ExportQualityPreset; label: string; kbps: number }[] = [
  { id: 'draft', label: 'Draft', kbps: 3500 },
  { id: 'web', label: 'Web', kbps: 8000 },
  { id: 'high', label: 'High', kbps: 16000 },
  { id: 'master', label: 'Master', kbps: 28000 },
];

function computeDims(aspectRatio: AspectRatioPreset, tier: ResolutionTier) {
  const base = ASPECT_RATIO_DIMENSIONS[aspectRatio] ?? ASPECT_RATIO_DIMENSIONS['16:9'];
  const factor = RES_OPTIONS.find((r) => r.id === tier)?.scale ?? 1;
  return {
    width: Math.max(320, Math.round((base.width * factor) / 2) * 2),
    height: Math.max(320, Math.round((base.height * factor) / 2) * 2),
  };
}

export function ExportVideoModal({
  open,
  projectName,
  settings,
  aspectRatio,
  totalDuration,
  isolated,
  webCodecsCaps = null,
  activeExportEngine = null,
  exportMetrics = null,
  ffmpegStatus,
  progress,
  etaSeconds,
  statusMessage,
  latestExport,
  onClose,
  onChangeSettings,
  onRenderImmediate,
  onCancelRender,
}: ExportVideoModalProps) {
  const currentRes: ResolutionTier =
    settings.resolutionTier === '720p' || settings.resolutionTier === '4k'
      ? settings.resolutionTier
      : '1080p';
  const currentFormat: ExportFormatId = settings.format === 'webm' ? 'webm' : 'mp4';
  const currentQuality: ExportQualityPreset = settings.qualityPreset ?? 'high';
  const currentFps = FPS_OPTIONS.includes(settings.fps) ? settings.fps : 30;

  const dims = useMemo(() => computeDims(aspectRatio, currentRes), [aspectRatio, currentRes]);
  const isBusy = ffmpegStatus === 'loading' || ffmpegStatus === 'processing';
  const pct = Math.max(0, Math.min(100, Math.round(progress)));

  const resolvedEngine: 'webcodecs' | 'ffmpeg' =
    exportMetrics?.engine ??
    activeExportEngine ??
    (webCodecsCaps?.engineMode === 'webcodecs' && (currentFormat === 'mp4' || currentFormat === 'webm')
      ? 'webcodecs'
      : 'ffmpeg');
  const engineLabel =
    resolvedEngine === 'webcodecs' ? 'Hardware WebCodecs' : 'Compatibility Mode';
  const liveFps = exportMetrics?.fps ?? null;

  if (!open) return null;

  const patchSettings = (patch: Partial<DeliverSettings>) => {
    const nextRes = (patch.resolutionTier ?? currentRes) as ResolutionTier;
    const nextDims = computeDims(aspectRatio, nextRes);
    onChangeSettings({
      ...settings,
      ...patch,
      width: nextDims.width,
      height: nextDims.height,
    });
  };

  return (
    <div
      id="cut-export-modal"
      className="cut-modal-backdrop cut-shell-export-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Export Video"
      onClick={() => {
        if (!isBusy) onClose();
      }}
    >
      <div className="cut-shell-export-modal" onClick={(e) => e.stopPropagation()}>
        <div className="cut-shell-export-head">
          <div className="cut-shell-export-title">
            <span className="cut-shell-export-icon">
              <Rocket size={15} />
            </span>
            <div>
              <strong>Export Video</strong>
              <small>
                {projectName || 'Untitled Video Project'} ·{' '}
                {resolvedEngine === 'webcodecs'
                  ? 'Hardware WebCodecs · MediaBunny (FFmpeg.wasm fallback)'
                  : 'Compatibility Mode · FFmpeg.wasm Fallback'}
              </small>
            </div>
          </div>
          <button
            id="cut-export-modal-close"
            type="button"
            className="cut-micro-btn"
            aria-label="Close export modal"
            disabled={isBusy}
            onClick={onClose}
          >
            <X size={14} />
          </button>
        </div>

        <div className="cut-shell-export-body">
          {/* Summary strip */}
          <div className="cut-shell-export-summary">
            <span>
              <Film size={12} /> {dims.width}×{dims.height} · {aspectRatio}
            </span>
            <span className="mono">{currentFps} FPS</span>
            <span className="mono">{fmtShortTime(totalDuration)}</span>
            <span
              id="cut-export-engine-badge"
              data-engine={resolvedEngine}
              className={`cut-shell-engine-pill ${resolvedEngine === 'webcodecs' ? 'hw' : 'fallback'}`}
              title={
                resolvedEngine === 'webcodecs'
                  ? 'Hardware WebCodecs + MediaBunny fast path (lazy FFmpeg.wasm fallback if needed)'
                  : 'Compatibility Mode: lazy FFmpeg.wasm software fallback'
              }
            >
              {resolvedEngine === 'webcodecs' ? <Zap size={11} /> : <Cpu size={11} />}
              <span>{engineLabel}</span>
            </span>
            <span className="cut-shell-coep-pill">
              <ShieldCheck size={11} /> {isolated ? 'COOP/COEP Isolated' : 'Single-Thread'}
            </span>
          </div>

          {/* Resolution */}
          <div className="cut-shell-export-field">
            <label>Resolution</label>
            <div className="cut-shell-seg-grid cols-3" role="radiogroup" aria-label="Export Resolution">
              {RES_OPTIONS.map((r) => (
                <button
                  key={r.id}
                  id={`cut-export-res-${r.id}`}
                  type="button"
                  role="radio"
                  aria-checked={currentRes === r.id}
                  className={`cut-shell-opt-btn ${currentRes === r.id ? 'active' : ''}`}
                  disabled={isBusy}
                  onClick={() => patchSettings({ resolutionTier: r.id })}
                >
                  <strong>{r.id.toUpperCase()}</strong>
                  <small>{r.label.replace(/^\S+\s*/, '')}</small>
                </button>
              ))}
            </div>
          </div>

          {/* Frame Rate & Format */}
          <div className="cut-shell-export-two-col">
            <div className="cut-shell-export-field">
              <label>Frame Rate (FPS)</label>
              <div className="cut-shell-seg-grid cols-3" role="radiogroup" aria-label="Frame Rate">
                {FPS_OPTIONS.map((fps) => (
                  <button
                    key={fps}
                    id={`cut-export-fps-${fps}`}
                    type="button"
                    role="radio"
                    aria-checked={currentFps === fps}
                    className={`cut-shell-opt-btn compact ${currentFps === fps ? 'active' : ''}`}
                    disabled={isBusy}
                    onClick={() => patchSettings({ fps })}
                  >
                    <strong>{fps}</strong>
                  </button>
                ))}
              </div>
            </div>

            <div className="cut-shell-export-field">
              <label>Format</label>
              <div className="cut-shell-seg-grid cols-2" role="radiogroup" aria-label="Format">
                {FORMAT_OPTIONS.map((fmt) => (
                  <button
                    key={fmt.id}
                    id={`cut-export-fmt-${fmt.id}`}
                    type="button"
                    role="radio"
                    aria-checked={currentFormat === fmt.id}
                    className={`cut-shell-opt-btn compact ${currentFormat === fmt.id ? 'active' : ''}`}
                    disabled={isBusy}
                    onClick={() =>
                      patchSettings({
                        format: fmt.id,
                      })
                    }
                  >
                    <strong>{fmt.label}</strong>
                    <small>{fmt.desc}</small>
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Quality */}
          <div className="cut-shell-export-field">
            <label>Quality</label>
            <div className="cut-shell-seg-grid cols-4" role="radiogroup" aria-label="Export Quality">
              {QUALITY_OPTIONS.map((q) => (
                <button
                  key={q.id}
                  id={`cut-export-qual-${q.id}`}
                  type="button"
                  role="radio"
                  aria-checked={currentQuality === q.id}
                  className={`cut-shell-opt-btn compact ${currentQuality === q.id ? 'active' : ''}`}
                  disabled={isBusy}
                  onClick={() =>
                    patchSettings({
                      qualityPreset: q.id,
                      bitrateKbps: q.kbps,
                    })
                  }
                >
                  <strong>{q.label}</strong>
                  <small>{(q.kbps / 1000).toFixed(1)} Mbps</small>
                </button>
              ))}
            </div>
          </div>

          {/* Live Progress Bar & Encoding FPS Readout */}
          {(isBusy || pct > 0 || latestExport?.outputUrl) && (
            <div className="cut-shell-export-progress-card">
              <div className="cut-shell-export-progress-head">
                <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                  {isBusy ? (
                    <Loader2 size={13} className="spin" color="#7C5CFF" />
                  ) : (
                    <CheckCircle2 size={13} color="#22c55e" />
                  )}
                  <span>{statusMessage || (isBusy ? 'Rendering video…' : 'Export complete')}</span>
                </span>
                <span id="cut-export-live-metrics" className="mono">
                  {liveFps != null ? `${liveFps.toFixed(1)} fps · ` : ''}
                  {pct}%{etaSeconds && isBusy ? ` · ~${Math.ceil(etaSeconds)}s` : ''}
                </span>
              </div>
              <div
                className="cut-shell-progress-track"
                role="progressbar"
                aria-valuenow={pct}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div className="cut-shell-progress-fill" style={{ width: `${pct}%` }} />
              </div>
              {exportMetrics && (exportMetrics.totalFrames > 0 || liveFps != null) && (
                <div
                  className="cut-shell-export-done-row"
                  style={{ opacity: 0.78, fontSize: '0.7rem', paddingTop: 2 }}
                >
                  <span className="mono">
                    {exportMetrics.engineLabel}
                    {exportMetrics.compositorBackend
                      ? ` · ${exportMetrics.compositorBackend.toUpperCase()} Blend`
                      : ''}
                  </span>
                  <span id="cut-export-fps-readout" className="mono">
                    {liveFps != null ? `${liveFps.toFixed(1)} fps` : `${currentFps} fps target`}
                    {exportMetrics.totalFrames > 0
                      ? ` · Frame ${exportMetrics.encodedFrames}/${exportMetrics.totalFrames}`
                      : ''}
                  </span>
                </div>
              )}
              {latestExport?.outputUrl && !isBusy && (
                <div className="cut-shell-export-done-row">
                  <span className="mono">
                    {latestExport.outputName} · {fmtBytes(latestExport.outputBytes ?? 0)}
                  </span>
                  <a
                    href={latestExport.outputUrl}
                    download={latestExport.outputName || `${projectName || 'cut-export'}.${currentFormat}`}
                    className="cut-shell-download-link"
                  >
                    <Download size={12} /> Download
                  </a>
                </div>
              )}
            </div>
          )}
        </div>

        <div className="cut-shell-export-foot">
          {isBusy && onCancelRender ? (
            <button
              id="cut-export-cancel-btn"
              type="button"
              className="cut-shell-share-btn"
              onClick={onCancelRender}
            >
              <XCircle size={13} /> Cancel Render
            </button>
          ) : (
            <button
              type="button"
              className="cut-shell-share-btn"
              onClick={onClose}
            >
              Close
            </button>
          )}
          <button
            id="cut-export-start-btn"
            type="button"
            className="cut-shell-export-pill"
            disabled={isBusy}
            onClick={onRenderImmediate}
          >
            {isBusy ? <Loader2 size={13} className="spin" /> : <Rocket size={13} />}
            <span>{isBusy ? `Exporting ${pct}%…` : `Export ${currentFormat.toUpperCase()}`}</span>
          </button>
        </div>
      </div>
    </div>
  );
}
