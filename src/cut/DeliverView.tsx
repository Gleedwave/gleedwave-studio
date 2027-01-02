import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Download,
  Cpu,
  Loader2,
  Plus,
  Play,
  CheckCircle2,
  AlertTriangle,
  ShieldCheck,
  ShieldAlert,
  Trash2,
  Film,
  HardDriveUpload,
  ExternalLink,
  Subtitles,
  Sparkles,
  XCircle,
} from 'lucide-react';
import {
  ASPECT_RATIO_DIMENSIONS,
  DELIVER_PRESETS,
  type AspectRatioPreset,
  type DeliverPresetId,
  type DeliverQueueItem,
  type DeliverSettings,
  type ExportFormatId,
  type ExportQualityPreset,
  type ExportRangeMode,
  type ReframeMode,
  type ResolutionTier,
  fmtBytes,
  fmtShortTime,
} from './types';

interface DeliverViewProps {
  projectName: string;
  settings: DeliverSettings;
  aspectRatio: AspectRatioPreset;
  reframeMode: ReframeMode;
  totalDuration: number;
  inPoint?: number | null;
  outPoint?: number | null;
  v1Count: number;
  a1Count: number;
  a2Count: number;
  t1Count: number;
  captionCount: number;
  isolated: boolean;
  ffmpegStatus: 'idle' | 'loading' | 'ready' | 'processing' | 'error';
  progress: number;
  etaSeconds?: number | null;
  statusMessage: string;
  lastLog: string;
  queue: DeliverQueueItem[];
  onChangeSettings: (next: DeliverSettings) => void;
  onDownloadSrt: () => void;
  onPreloadCore: () => void;
  onAddToQueue: () => void;
  onRemoveFromQueue: (id: string) => void;
  onRenderQueue: () => void;
  onRenderImmediate: () => void;
  onCancelRender?: () => void;
}

const PRESET_IDS: DeliverPresetId[] = [
  'youtube-1080p',
  'shorts-9x16',
  'prores-hq',
  'fast-copy',
  'wav-audio',
];

const FORMAT_OPTIONS: { id: ExportFormatId; label: string; ext: string }[] = [
  { id: 'mp4', label: 'MP4 (H.264)', ext: 'mp4' },
  { id: 'mov', label: 'MOV (QuickTime)', ext: 'mov' },
  { id: 'webm', label: 'WebM (VP9)', ext: 'webm' },
  { id: 'mkv', label: 'MKV (Matroska)', ext: 'mkv' },
  { id: 'gif', label: 'Animated GIF', ext: 'gif' },
  { id: 'mp3', label: 'MP3 Audio', ext: 'mp3' },
  { id: 'flac', label: 'FLAC Lossless', ext: 'flac' },
  { id: 'wav', label: 'WAV Audio', ext: 'wav' },
];

const RES_TIERS: { id: ResolutionTier; label: string; scale: number }[] = [
  { id: '720p', label: '720p', scale: 720 / 1080 },
  { id: '1080p', label: '1080p', scale: 1 },
  { id: '2k', label: '2K', scale: 1440 / 1080 },
  { id: '4k', label: '4K', scale: 2 },
];

const QUALITY_TIERS: { id: ExportQualityPreset; label: string; kbps: number }[] = [
  { id: 'draft', label: 'Draft', kbps: 3500 },
  { id: 'web', label: 'Web', kbps: 8000 },
  { id: 'high', label: 'High', kbps: 16000 },
  { id: 'master', label: 'Master', kbps: 28000 },
];

function computeTierDimensions(
  aspectRatio: AspectRatioPreset,
  tier: ResolutionTier,
): { width: number; height: number } {
  const base = ASPECT_RATIO_DIMENSIONS[aspectRatio] ?? ASPECT_RATIO_DIMENSIONS['16:9'];
  const factor = RES_TIERS.find((t) => t.id === tier)?.scale ?? 1;
  const w = Math.max(320, Math.round((base.width * factor) / 2) * 2);
  const h = Math.max(320, Math.round((base.height * factor) / 2) * 2);
  return { width: w, height: h };
}

export function DeliverView({
  projectName,
  settings,
  aspectRatio,
  reframeMode,
  totalDuration,
  inPoint = null,
  outPoint = null,
  v1Count,
  a1Count,
  a2Count,
  t1Count,
  captionCount,
  isolated,
  ffmpegStatus,
  progress,
  etaSeconds = null,
  statusMessage,
  lastLog,
  queue,
  onChangeSettings,
  onDownloadSrt,
  onPreloadCore,
  onAddToQueue,
  onRemoveFromQueue,
  onRenderQueue,
  onRenderImmediate,
  onCancelRender,
}: DeliverViewProps) {
  const navigate = useNavigate();
  const [driveNotice, setDriveNotice] = useState<string | null>(null);
  const [uploadingDrive, setUploadingDrive] = useState(false);

  const driveApiUrl = (import.meta.env.VITE_DRIVE_API_URL as string | undefined)?.trim() || '';
  const safeQueue = queue ?? [];
  const isBusy = ffmpegStatus === 'loading' || ffmpegStatus === 'processing';
  const activeFormat: ExportFormatId =
    settings.format ?? (settings.presetId === 'wav-audio' ? 'wav' : 'mp4');
  const activeTier: ResolutionTier = settings.resolutionTier ?? '1080p';
  const activeQuality: ExportQualityPreset = settings.qualityPreset ?? 'web';
  const activeRange: ExportRangeMode = settings.rangeMode ?? 'entire';
  const isAudioOnly =
    activeFormat === 'wav' || activeFormat === 'mp3' || settings.presetId === 'wav-audio';
  const rangeStart = activeRange === 'inout' ? (inPoint ?? 0) : 0;
  const rangeEnd =
    activeRange === 'inout'
      ? (outPoint ?? Math.max(totalDuration, rangeStart + 0.5))
      : totalDuration;
  const effectiveDuration = Math.max(0.5, rangeEnd - rangeStart);
  const estBytes = Math.round(((settings.bitrateKbps * 1000) / 8) * effectiveDuration);
  const presetMeta =
    DELIVER_PRESETS[settings.presetId] ?? DELIVER_PRESETS['youtube-1080p'];
  const activeExt =
    FORMAT_OPTIONS.find((f) => f.id === activeFormat)?.ext ?? presetMeta.ext;

  const handlePostToShowcase = (job?: DeliverQueueItem) => {
    const targetJob =
      job ?? safeQueue.find((q) => q.status === 'done' && q.outputBlob);
    if (targetJob?.outputBlob) {
      const file = new File(
        [targetJob.outputBlob],
        targetJob.outputName ?? `${projectName || 'cut-render'}.${activeExt}`,
        { type: targetJob.outputBlob.type || 'video/mp4' },
      );
      navigate('/showcase', {
        state: {
          showcaseDraft: {
            title: projectName || 'Gleedwave Cut Video',
            file,
            tags: 'cut,video,studio',
          },
        },
      });
      return;
    }
    navigate('/showcase', {
      state: {
        showcaseDraft: {
          title: projectName || 'Gleedwave Cut Video',
          tags: 'cut,video,studio',
        },
      },
    });
  };

  const handleSendToDrive = async (job?: DeliverQueueItem) => {
    if (!driveApiUrl) {
      setDriveNotice(
        'Connect Drive R2 — Configure VITE_DRIVE_API_URL to push renders directly to drive.gleedwave.ai (local download remains 100% available).',
      );
      return;
    }

    const targetJob =
      job ?? safeQueue.find((q) => q.status === 'done' && q.outputBlob);
    if (!targetJob?.outputBlob) {
      setDriveNotice('Render a video or audio clip first, then send it to Drive.');
      return;
    }

    try {
      setUploadingDrive(true);
      setDriveNotice(`Uploading ${targetJob.outputName ?? 'render'} to Gleedwave Drive…`);
      const form = new FormData();
      form.append(
        'file',
        targetJob.outputBlob,
        targetJob.outputName ?? `${projectName || 'render'}.${activeExt}`,
      );
      form.append('project', projectName || 'Gleedwave Cut');
      const res = await fetch(`${driveApiUrl.replace(/\/+$/, '')}/upload`, {
        method: 'POST',
        body: form,
      });
      if (!res.ok) throw new Error(`Drive upload failed (HTTP ${res.status}).`);
      setDriveNotice(`Uploaded ${targetJob.outputName ?? 'render'} to Gleedwave Drive.`);
    } catch (err) {
      setDriveNotice(
        err instanceof Error ? err.message : 'Unable to upload to Drive.',
      );
    } finally {
      setUploadingDrive(false);
    }
  };

  const selectPreset = (presetId: DeliverPresetId) => {
    const p = DELIVER_PRESETS[presetId];
    onChangeSettings({
      ...settings,
      presetId,
      format: presetId === 'wav-audio' ? 'wav' : 'mp4',
      width: p.width,
      height: p.height,
      fps: p.fps,
      bitrateKbps: p.bitrateKbps,
    });
  };

  const selectFormat = (format: ExportFormatId) => {
    onChangeSettings({
      ...settings,
      format,
      presetId: format === 'wav' ? 'wav-audio' : settings.presetId === 'wav-audio' ? 'youtube-1080p' : settings.presetId,
      bitrateKbps:
        format === 'mp3'
          ? 320
          : format === 'wav'
            ? 1536
            : format === 'gif'
              ? 4000
              : settings.bitrateKbps,
    });
  };

  const selectResolutionTier = (tier: ResolutionTier) => {
    const dims = computeTierDimensions(aspectRatio, tier);
    onChangeSettings({
      ...settings,
      resolutionTier: tier,
      width: dims.width,
      height: dims.height,
    });
  };

  const selectQualityPreset = (qualityPreset: ExportQualityPreset) => {
    const match = QUALITY_TIERS.find((q) => q.id === qualityPreset);
    onChangeSettings({
      ...settings,
      qualityPreset,
      bitrateKbps: match?.kbps ?? settings.bitrateKbps,
    });
  };

  return (
    <div className="cut-deliver-page" id="cut-deliver-modal">
      {/* Left: Render Settings & Presets */}
      <aside className="cut-deliver-settings">
        <div className="cut-section-cap">Output Format</div>
        <div className="cut-deliver-chip-grid" role="radiogroup" aria-label="Export format">
          {FORMAT_OPTIONS.map((fmt) => (
            <button
              key={fmt.id}
              id={`deliver-format-${fmt.id}`}
              type="button"
              className={`cut-deliver-chip ${activeFormat === fmt.id ? 'active' : ''}`}
              onClick={() => selectFormat(fmt.id)}
            >
              {fmt.label}
            </button>
          ))}
        </div>

        <div className="cut-section-cap" style={{ marginTop: 8 }}>Quick Presets</div>
        <div className="cut-deliver-preset-list">
          {PRESET_IDS.map((pid) => {
            const meta = DELIVER_PRESETS[pid];
            return (
              <button
                key={pid}
                id={`deliver-preset-${pid}`}
                type="button"
                className={`cut-deliver-preset ${settings.presetId === pid ? 'active' : ''}`}
                onClick={() => selectPreset(pid)}
              >
                <span style={{ fontWeight: 650, fontSize: '0.78rem' }}>
                  {meta.label}
                </span>
                <span style={{ fontSize: '0.66rem', opacity: 0.72 }}>
                  {meta.desc}
                </span>
              </button>
            );
          })}
        </div>

        <div className="cut-section-cap" style={{ marginTop: 8 }}>
          Resolution &amp; Quality ({aspectRatio} · {reframeMode === 'fill' ? 'Fill' : 'Fit'})
        </div>

        {!isAudioOnly && settings.presetId !== 'fast-copy' && (
          <>
            <div className="cut-deliver-tier-row">
              {RES_TIERS.map((tier) => (
                <button
                  key={tier.id}
                  id={`deliver-res-${tier.id}`}
                  type="button"
                  className={`cut-deliver-chip ${activeTier === tier.id ? 'active' : ''}`}
                  onClick={() => selectResolutionTier(tier.id)}
                >
                  {tier.label}
                </button>
              ))}
            </div>
            <div className="cut-deliver-tier-row">
              {QUALITY_TIERS.map((q) => (
                <button
                  key={q.id}
                  id={`deliver-qual-${q.id}`}
                  type="button"
                  className={`cut-deliver-chip ${activeQuality === q.id ? 'active' : ''}`}
                  onClick={() => selectQualityPreset(q.id)}
                >
                  {q.label}
                </button>
              ))}
            </div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
              <label className="control-row">
                <span className="control-label-row">Width</span>
                <input
                  type="number"
                  className="cut-nle-input mono"
                  value={settings.width}
                  min={320}
                  max={5120}
                  step={2}
                  onChange={(e) =>
                    onChangeSettings({ ...settings, width: Number(e.target.value) || 1920 })
                  }
                />
              </label>
              <label className="control-row">
                <span className="control-label-row">Height</span>
                <input
                  type="number"
                  className="cut-nle-input mono"
                  value={settings.height}
                  min={320}
                  max={3840}
                  step={2}
                  onChange={(e) =>
                    onChangeSettings({ ...settings, height: Number(e.target.value) || 1080 })
                  }
                />
              </label>
            </div>
          </>
        )}

        {!isAudioOnly && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
            <label className="control-row">
              <span className="control-label-row">Frame Rate</span>
              <select
                id="deliver-fps-select"
                className="cut-nle-input mono"
                value={settings.fps}
                onChange={(e) =>
                  onChangeSettings({ ...settings, fps: Number(e.target.value) })
                }
              >
                <option value={24}>24 fps</option>
                <option value={30}>30 fps</option>
                <option value={60}>60 fps</option>
              </select>
            </label>

            <label className="control-row">
              <span className="control-label-row">Bitrate (kbps)</span>
              <input
                type="number"
                className="cut-nle-input mono"
                value={settings.bitrateKbps}
                min={500}
                max={50000}
                step={500}
                onChange={(e) =>
                  onChangeSettings({
                    ...settings,
                    bitrateKbps: Number(e.target.value) || 8000,
                  })
                }
              />
            </label>
          </div>
        )}

        {/* Export Range: Entire Timeline vs In/Out Markers */}
        <div className="cut-section-cap" style={{ marginTop: 6 }}>Export Range</div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 5 }}>
          <button
            id="deliver-range-entire"
            type="button"
            className={`cut-deliver-chip ${activeRange === 'entire' ? 'active' : ''}`}
            onClick={() => onChangeSettings({ ...settings, rangeMode: 'entire' })}
          >
            Entire Timeline
          </button>
          <button
            id="deliver-range-inout"
            type="button"
            className={`cut-deliver-chip ${activeRange === 'inout' ? 'active' : ''}`}
            onClick={() => onChangeSettings({ ...settings, rangeMode: 'inout' })}
            title="Export between I and O timeline markers"
          >
            In / Out ({fmtShortTime(inPoint ?? 0)}–{fmtShortTime(outPoint ?? totalDuration)})
          </button>
        </div>

        {!isAudioOnly && settings.presetId !== 'fast-copy' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: '4px 0' }}>
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: '0.76rem',
                cursor: 'pointer',
              }}
            >
              <input
                id="deliver-burn-titles"
                type="checkbox"
                checked={settings.burnTextOverlays}
                onChange={(e) =>
                  onChangeSettings({
                    ...settings,
                    burnTextOverlays: e.target.checked,
                  })
                }
              />
              <span>Burn in T1 Titles &amp; Lower-Thirds</span>
            </label>

            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: '0.76rem',
                cursor: 'pointer',
              }}
            >
              <input
                id="deliver-burn-captions"
                type="checkbox"
                checked={settings.burnCaptions}
                onChange={(e) =>
                  onChangeSettings({
                    ...settings,
                    burnCaptions: e.target.checked,
                  })
                }
              />
              <span>
                Burn in SRT Captions{' '}
                <span className="mono" style={{ opacity: 0.65 }}>
                  ({captionCount} cues)
                </span>
              </span>
            </label>
          </div>
        )}

        {captionCount > 0 && (
          <button
            id="deliver-download-srt-btn"
            type="button"
            className="cut-nle-btn"
            onClick={onDownloadSrt}
          >
            <Subtitles size={13} /> Download Synced .SRT ({captionCount} cues)
          </button>
        )}

        <div className="cut-deliver-est">
          <div>
            <span style={{ opacity: 0.7 }}>Format</span>
            <strong className="mono">.{activeExt.toUpperCase()}</strong>
          </div>
          <div>
            <span style={{ opacity: 0.7 }}>Duration</span>
            <strong className="mono">{fmtShortTime(effectiveDuration)}</strong>
          </div>
          <div>
            <span style={{ opacity: 0.7 }}>Est. Size</span>
            <strong className="mono">~{fmtBytes(estBytes)}</strong>
          </div>
        </div>

        <div style={{ display: 'flex', gap: 6, marginTop: 4 }}>
          <button
            id="deliver-add-queue-btn"
            type="button"
            className="cut-nle-btn"
            style={{ flex: 1 }}
            onClick={onAddToQueue}
          >
            <Plus size={13} /> Add to Queue
          </button>
          <button
            id="deliver-render-now-btn"
            type="button"
            className="cut-nle-btn primary"
            style={{ flex: 1 }}
            onClick={onRenderImmediate}
            disabled={isBusy || (v1Count === 0 && !isAudioOnly)}
          >
            {isBusy ? <Loader2 size={13} className="spin" /> : <Download size={13} />}
            Render Now
          </button>
        </div>

        <button
          id="deliver-send-drive-btn"
          type="button"
          className="cut-nle-btn"
          style={{ width: '100%' }}
          onClick={() => void handleSendToDrive()}
          disabled={uploadingDrive}
        >
          {uploadingDrive ? (
            <Loader2 size={13} className="spin" />
          ) : (
            <HardDriveUpload size={13} />
          )}
          {driveApiUrl ? 'Send to Drive' : 'Send to Drive (Connect Drive R2)'}
        </button>

        <button
          id="deliver-post-showcase-btn"
          type="button"
          className="cut-nle-btn"
          style={{ width: '100%' }}
          onClick={() => handlePostToShowcase()}
        >
          <Sparkles size={13} />
          Post to Showcase
        </button>

        {driveNotice && (
          <div className="cut-drive-notice" role="status">
            <span>{driveNotice}</span>
            <a
              href="https://drive.gleedwave.ai"
              target="_blank"
              rel="noreferrer"
              className="cut-drive-link"
            >
              Open Drive <ExternalLink size={11} />
            </a>
          </div>
        )}
      </aside>

      {/* Right: Render Queue + Engine Telemetry */}
      <div className="cut-deliver-queue-pane">
        <div className="cut-media-topbar">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <span style={{ fontWeight: 700, fontSize: '0.88rem' }}>
              Render Queue
            </span>
            <span className="cut-nle-pill mono">
              {v1Count} V1 · {a1Count + a2Count} Audio · {t1Count} T1
            </span>
          </div>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              id="deliver-preload-core-btn"
              type="button"
              className="cut-nle-btn"
              onClick={onPreloadCore}
              disabled={isBusy || ffmpegStatus === 'ready'}
            >
              {ffmpegStatus === 'loading' ? (
                <Loader2 size={13} className="spin" />
              ) : (
                <Cpu size={13} />
              )}
              {ffmpegStatus === 'ready' ? 'ffmpeg.wasm Ready' : 'Preload FFmpeg Core'}
            </button>
            <button
              id="deliver-render-all-btn"
              type="button"
              className="cut-nle-btn primary"
              onClick={onRenderQueue}
              disabled={isBusy || safeQueue.filter((q) => q.status === 'queued').length === 0}
            >
              <Play size={13} /> Render All ({safeQueue.filter((q) => q.status === 'queued').length})
            </button>
          </div>
        </div>

        <div className="cut-deliver-body">
          {/* Active Engine Status Card with Live ETA & Cancel */}
          <div className="cut-deliver-status-card">
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: '0.8rem' }}>
                {isolated ? (
                  <ShieldCheck size={16} color="#10b981" />
                ) : (
                  <ShieldAlert size={16} color="#f59e0b" />
                )}
                <span>{statusMessage}</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                {etaSeconds !== null && isBusy && (
                  <span className="mono" style={{ fontSize: '0.72rem', opacity: 0.72 }}>
                    ETA ~{Math.max(1, Math.round(etaSeconds))}s
                  </span>
                )}
                <span className="mono" style={{ fontSize: '0.76rem', fontWeight: 700 }}>
                  {progress}%
                </span>
                {onCancelRender && (
                  <button
                    id="deliver-cancel-btn"
                    type="button"
                    className="cut-nle-btn danger"
                    onClick={onCancelRender}
                    disabled={!isBusy}
                    title="Cancel active ffmpeg.wasm render"
                  >
                    <XCircle size={12} /> Cancel
                  </button>
                )}
              </div>
            </div>
            <div className="progress-track">
              <div className="progress-fill" style={{ width: `${progress}%` }} />
            </div>
            {lastLog && (
              <div className="cut-deliver-log mono">{lastLog}</div>
            )}
          </div>

          {/* Queue Jobs */}
          {safeQueue.length === 0 ? (
            <div className="cut-media-empty" style={{ minHeight: 220 }}>
              <Film size={26} color="#3b82f6" />
              <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>
                No render jobs queued for &ldquo;{projectName}&rdquo;
              </div>
              <div style={{ fontSize: '0.78rem', opacity: 0.72 }}>
                Pick a preset on the left and click <strong>Add to Queue</strong> or{' '}
                <strong>Render Now</strong> to encode locally with self-hosted ffmpeg.wasm.
              </div>
            </div>
          ) : (
            <div className="cut-queue-list">
              {safeQueue.map((job) => (
                <div key={job.id} className="cut-queue-card">
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                    <div>
                      <div style={{ fontWeight: 700, fontSize: '0.84rem' }}>
                        {job.name}
                      </div>
                      <div className="mono" style={{ fontSize: '0.7rem', opacity: 0.72 }}>
                        {(DELIVER_PRESETS[job.presetId] ?? DELIVER_PRESETS['youtube-1080p']).label} · {job.resolution}
                        {job.fps > 0 ? ` · ${job.fps}fps` : ''}
                      </div>
                    </div>

                    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                      {job.status === 'done' && job.outputUrl && (
                        <>
                          <a
                            href={job.outputUrl}
                            download={job.outputName}
                            className="cut-nle-btn primary"
                          >
                            <Download size={12} /> Download (
                            {job.outputBytes ? fmtBytes(job.outputBytes) : 'file'})
                          </a>
                          <button
                            type="button"
                            className="cut-nle-btn"
                            title={driveApiUrl ? 'Upload render to Drive' : 'Connect Drive R2'}
                            onClick={() => void handleSendToDrive(job)}
                            disabled={uploadingDrive}
                          >
                            <HardDriveUpload size={12} /> Drive
                          </button>
                        </>
                      )}
                      {job.status === 'done' && (
                        <CheckCircle2 size={16} color="#10b981" />
                      )}
                      {job.status === 'error' && (
                        <AlertTriangle size={16} color="#ef4444" />
                      )}
                      {job.status === 'rendering' && (
                        <Loader2 size={15} className="spin" color="#3b82f6" />
                      )}
                      <button
                        type="button"
                        className="cut-nle-btn icon"
                        title="Remove job"
                        onClick={() => onRemoveFromQueue(job.id)}
                      >
                        <Trash2 size={12} />
                      </button>
                    </div>
                  </div>

                  {job.status === 'rendering' && (
                    <div className="progress-track">
                      <div
                        className="progress-fill"
                        style={{ width: `${job.progress}%` }}
                      />
                    </div>
                  )}

                  {job.error && (
                    <div style={{ fontSize: '0.74rem', color: '#f87171' }}>
                      {job.error}
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default DeliverView;

