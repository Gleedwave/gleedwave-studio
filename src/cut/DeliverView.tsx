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
} from 'lucide-react';
import {
  DELIVER_PRESETS,
  type AspectRatioPreset,
  type DeliverPresetId,
  type DeliverQueueItem,
  type DeliverSettings,
  type ReframeMode,
  fmtBytes,
  fmtShortTime,
} from './types';

interface DeliverViewProps {
  projectName: string;
  settings: DeliverSettings;
  aspectRatio: AspectRatioPreset;
  reframeMode: ReframeMode;
  totalDuration: number;
  v1Count: number;
  a1Count: number;
  a2Count: number;
  t1Count: number;
  captionCount: number;
  isolated: boolean;
  ffmpegStatus: 'idle' | 'loading' | 'ready' | 'processing' | 'error';
  progress: number;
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
}

const PRESET_IDS: DeliverPresetId[] = [
  'youtube-1080p',
  'shorts-9x16',
  'prores-hq',
  'fast-copy',
  'wav-audio',
];

export function DeliverView({
  projectName,
  settings,
  aspectRatio,
  reframeMode,
  totalDuration,
  v1Count,
  a1Count,
  a2Count,
  t1Count,
  captionCount,
  isolated,
  ffmpegStatus,
  progress,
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
}: DeliverViewProps) {
  const navigate = useNavigate();
  const [driveNotice, setDriveNotice] = useState<string | null>(null);
  const [uploadingDrive, setUploadingDrive] = useState(false);

  const driveApiUrl = (import.meta.env.VITE_DRIVE_API_URL as string | undefined)?.trim() || '';
  const safeQueue = queue ?? [];
  const isBusy = ffmpegStatus === 'loading' || ffmpegStatus === 'processing';
  const estBytes = Math.round(((settings.bitrateKbps * 1000) / 8) * Math.max(1, totalDuration));
  const presetMeta =
    DELIVER_PRESETS[settings.presetId] ?? DELIVER_PRESETS['youtube-1080p'];

  const handlePostToShowcase = (job?: DeliverQueueItem) => {
    const targetJob =
      job ?? safeQueue.find((q) => q.status === 'done' && q.outputBlob);
    if (targetJob?.outputBlob) {
      const file = new File(
        [targetJob.outputBlob],
        targetJob.outputName ?? `${projectName || 'cut-render'}.mp4`,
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
      setDriveNotice('Render a video or WAV clip first, then send it to Drive.');
      return;
    }

    try {
      setUploadingDrive(true);
      setDriveNotice(`Uploading ${targetJob.outputName ?? 'render'} to Gleedwave Drive…`);
      const form = new FormData();
      form.append(
        'file',
        targetJob.outputBlob,
        targetJob.outputName ?? `${projectName || 'render'}.${presetMeta.ext}`,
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
      width: p.width,
      height: p.height,
      fps: p.fps,
      bitrateKbps: p.bitrateKbps,
    });
  };

  return (
    <div className="cut-deliver-page">
      {/* Left: Render Settings & Presets */}
      <aside className="cut-deliver-settings">
        <div className="cut-section-cap">Render Presets</div>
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
                <span style={{ fontWeight: 650, fontSize: '0.8rem' }}>
                  {meta.label}
                </span>
                <span style={{ fontSize: '0.68rem', opacity: 0.72 }}>
                  {meta.desc}
                </span>
              </button>
            );
          })}
        </div>

        <div className="cut-section-cap" style={{ marginTop: 10 }}>
          Output Specification ({aspectRatio} · {reframeMode === 'fill' ? 'Fill Crop' : 'Fit'})
        </div>

        {settings.presetId !== 'wav-audio' && settings.presetId !== 'fast-copy' && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <label className="control-row">
              <span className="control-label-row">Width</span>
              <input
                type="number"
                className="cut-nle-input mono"
                value={settings.width}
                min={320}
                max={3840}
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
        )}

        {settings.presetId !== 'wav-audio' && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
            <label className="control-row">
              <span className="control-label-row">Frame Rate</span>
              <select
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
                min={1000}
                max={40000}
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

        {settings.presetId !== 'wav-audio' && settings.presetId !== 'fast-copy' && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 4, padding: '4px 0' }}>
            <label
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: 8,
                fontSize: '0.78rem',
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
                fontSize: '0.78rem',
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
            <strong className="mono">.{presetMeta.ext.toUpperCase()}</strong>
          </div>
          <div>
            <span style={{ opacity: 0.7 }}>Duration</span>
            <strong className="mono">{fmtShortTime(totalDuration)}</strong>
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
            disabled={isBusy || (v1Count === 0 && settings.presetId !== 'wav-audio')}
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
          {/* Active Engine Status Card */}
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
              <span className="mono" style={{ fontSize: '0.76rem', fontWeight: 700 }}>
                {progress}%
              </span>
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
