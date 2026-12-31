import { useMemo, useRef, useState } from 'react';
import { X, Download, AlertTriangle, CheckCircle2, Film, Music } from 'lucide-react';
import { LOUDNESS_TARGETS } from '../audio/lufsMeter.ts';
import { EXPORT_PRESETS } from '../export/exportPresets.ts';
import type { ExportPresetId } from '../export/exportPresets.ts';
import { buildExportPlan, validateExportPlan } from '../export/exportPlanner.ts';
import type {
  CaptionSidecarFormat,
  ExportProjectSummary,
  ExportQualityMode,
  ExportRangeMode,
} from '../export/exportPlanner.ts';
import {
  ExportCancelledError,
  createExportRunner,
  isWebCodecsAvailable,
} from '../export/exportRunner.ts';
import type {
  EncoderBackend,
  ExportProgress,
  ExportResult,
  ExportRunner,
} from '../export/exportRunner.ts';

interface ExportDialogProps {
  open: boolean;
  onClose: () => void;
  project: ExportProjectSummary;
}

const PRESET_ORDER: ExportPresetId[] = [
  'youtube1080p',
  'youtube4k',
  'reels9x16',
  'social1x1',
  'webmDraft',
  'audioOnly',
];

function formatBytes(bytes: number): string {
  if (bytes <= 0) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function formatEta(etaMs: number | null): string {
  if (etaMs === null) return 'Estimating…';
  if (etaMs < 1000) return `${etaMs} ms`;
  return `${(etaMs / 1000).toFixed(1)} s`;
}

/**
 * Lazy simulated/fallback encoder backend for the /cut-v2 preview shell so
 * progress, ETA, cancellation, and SRT/VTT sidecar downloads work immediately
 * without bundling heavy muxer weights on startup.
 */
async function loadPreviewFallbackBackend(): Promise<EncoderBackend> {
  return {
    kind: 'fallback',
    async encode(plan, hooks) {
      const total = Math.max(1, Math.min(plan.frameCount || 24, 60));
      for (let f = 1; f <= total; f++) {
        if (hooks.signal.aborted) {
          throw new ExportCancelledError();
        }
        await new Promise((resolve) => setTimeout(resolve, 18));
        hooks.onFrame(f, total);
      }
      hooks.onPhase('muxing', `Packaging ${plan.preset.container.toUpperCase()}`);
      await new Promise((resolve) => setTimeout(resolve, 40));
      const manifest = JSON.stringify(
        {
          preset: plan.preset.id,
          mode: plan.mode,
          dimensions: `${plan.width}x${plan.height}`,
          fps: plan.fps,
          durationMs: plan.durationMs,
          targetLufs: plan.targetLufs,
          videoDenoise: plan.videoDenoise,
          voiceDenoise: plan.voiceDenoise,
        },
        null,
        2
      );
      return new Blob([manifest], { type: plan.preset.mimeType });
    },
  };
}

export function ExportDialog({ open, onClose, project }: ExportDialogProps) {
  const [presetId, setPresetId] = useState<ExportPresetId>('youtube1080p');
  const [mode, setMode] = useState<ExportQualityMode>('hq');
  const [range, setRange] = useState<ExportRangeMode>('full');
  const [captionSidecar, setCaptionSidecar] = useState<CaptionSidecarFormat>('srt');
  const [normalizeAudio, setNormalizeAudio] = useState(true);
  const [targetLufs, setTargetLufs] = useState<number>(LOUDNESS_TARGETS.youtube);
  const [filename, setFilename] = useState(project.title?.trim() || 'gleedwave-cut-v2');

  const [progress, setProgress] = useState<ExportProgress | null>(null);
  const [result, setResult] = useState<ExportResult | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const runnerRef = useRef<ExportRunner | null>(null);

  const preset = EXPORT_PRESETS[presetId];

  const plan = useMemo(
    () =>
      buildExportPlan(project, preset, {
        mode,
        range,
        captionSidecar,
        normalizeAudio,
        targetLufs,
      }),
    [project, preset, mode, range, captionSidecar, normalizeAudio, targetLufs]
  );

  const validation = useMemo(() => validateExportPlan(plan), [plan]);

  if (!open) return null;

  const isRunning =
    progress !== null &&
    (progress.phase === 'preparing' ||
      progress.phase === 'encoding' ||
      progress.phase === 'muxing' ||
      progress.phase === 'captions');

  const handleStart = async () => {
    setErrorMsg(null);
    setResult(null);
    const runner = createExportRunner({
      plan,
      baseFilename: filename,
      detectWebCodecs: () => false, // Use preview fallback backend until WebCodecs muxer chunk is wired
      loadFallbackBackend: loadPreviewFallbackBackend,
      onProgress: (ev) => setProgress(ev),
    });
    runnerRef.current = runner;
    try {
      const res = await runner.start();
      setResult(res);
    } catch (err: unknown) {
      if (err instanceof ExportCancelledError) {
        setErrorMsg('Export cancelled.');
      } else {
        setErrorMsg(err instanceof Error ? err.message : String(err));
      }
    } finally {
      runnerRef.current = null;
    }
  };

  const handleCancel = () => {
    runnerRef.current?.cancel();
  };

  const triggerDownload = (blob: Blob, name: string) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const webCodecsDetected = isWebCodecsAvailable();

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Export Project"
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 100,
        background: 'rgba(0, 0, 0, 0.72)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 16,
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget && !isRunning) onClose();
      }}
    >
      <div
        style={{
          width: '100%',
          maxWidth: 680,
          maxHeight: '90vh',
          overflowY: 'auto',
          background: '#111115',
          border: '1px solid #1f2430',
          borderRadius: 14,
          color: '#f8fafc',
          boxShadow: '0 24px 64px rgba(0, 0, 0, 0.65)',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {/* Header */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '14px 18px',
            borderBottom: '1px solid #1f2430',
          }}
        >
          <div>
            <h2 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>Export Cut v2</h2>
            <p style={{ margin: '2px 0 0', fontSize: 12, color: '#94a3b8' }}>
              WebCodecs: {webCodecsDetected ? 'Available' : 'Fallback mode'} · Zero-bloat lazy encoder
            </p>
          </div>
          <button
            type="button"
            aria-label="Close export dialog"
            onClick={onClose}
            disabled={isRunning}
            style={{
              background: '#09090b',
              border: '1px solid #1f2430',
              borderRadius: 8,
              color: '#94a3b8',
              width: 32,
              height: 32,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: isRunning ? 'not-allowed' : 'pointer',
            }}
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: 18, display: 'flex', flexDirection: 'column', gap: 16 }}>
          {/* Quick Export Presets (1080p / 4K / Social 9:16) */}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, flexWrap: 'wrap' }}>
            <span style={{ fontSize: 11, fontWeight: 600, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
              Quick Presets
            </span>
            <div style={{ display: 'flex', gap: 6 }}>
              {(
                [
                  ['youtube1080p', '1080p'],
                  ['youtube4k', '4K'],
                  ['reels9x16', 'Social 9:16'],
                ] as const
              ).map(([id, shortLabel]) => {
                const active = presetId === id;
                return (
                  <button
                    key={id}
                    type="button"
                    data-testid={`export-quick-${id}`}
                    disabled={isRunning}
                    onClick={() => {
                      setPresetId(id);
                      setTargetLufs(EXPORT_PRESETS[id].defaultTargetLufs);
                    }}
                    style={{
                      height: 26,
                      padding: '0 10px',
                      borderRadius: 6,
                      border: '1px solid',
                      borderColor: active ? '#3b82f6' : '#27272a',
                      background: active ? 'rgba(37, 99, 235, 0.24)' : '#09090b',
                      color: active ? '#93c5fd' : '#e4e4e7',
                      fontSize: 11.5,
                      fontWeight: 600,
                      cursor: isRunning ? 'not-allowed' : 'pointer',
                    }}
                  >
                    {shortLabel}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Preset Grid */}
          <div>
            <label style={{ display: 'block', fontSize: 11, fontWeight: 600, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.05em', marginBottom: 8 }}>
              Export Preset
            </label>
            <div
              style={{
                display: 'grid',
                gridTemplateColumns: 'repeat(auto-fill, minmax(185px, 1fr))',
                gap: 8,
              }}
            >
              {PRESET_ORDER.map((id) => {
                const p = EXPORT_PRESETS[id];
                const active = id === presetId;
                return (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      setPresetId(id);
                      setTargetLufs(p.defaultTargetLufs);
                    }}
                    disabled={isRunning}
                    style={{
                      textAlign: 'left',
                      padding: '10px 12px',
                      borderRadius: 10,
                      border: '1px solid',
                      borderColor: active ? '#2563eb' : '#1f2430',
                      background: active ? 'rgba(37, 99, 235, 0.16)' : '#09090b',
                      color: '#f8fafc',
                      cursor: isRunning ? 'not-allowed' : 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 4,
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 }}>
                      <span style={{ fontSize: 13, fontWeight: 600 }}>{p.label}</span>
                      {p.videoCodec ? <Film size={13} color="#60a5fa" /> : <Music size={13} color="#34d399" />}
                    </div>
                    <span style={{ fontSize: 11, color: '#94a3b8' }}>
                      {p.videoCodec ? `${p.width}×${p.height} · ${p.fps} fps` : '48 kHz Stereo PCM'} · {p.container.toUpperCase()}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Options Row */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(160px, 1fr))',
              gap: 12,
            }}
          >
            <div>
              <label style={{ display: 'block', fontSize: 11, color: '#94a3b8', marginBottom: 6 }}>
                Quality Mode
              </label>
              <div style={{ display: 'flex', gap: 6 }}>
                {(['fast', 'hq'] as const).map((m) => (
                  <button
                    key={m}
                    type="button"
                    onClick={() => setMode(m)}
                    disabled={isRunning}
                    style={{
                      flex: 1,
                      padding: '7px 10px',
                      borderRadius: 7,
                      border: '1px solid',
                      borderColor: mode === m ? '#2563eb' : '#1f2430',
                      background: mode === m ? 'rgba(37, 99, 235, 0.2)' : '#09090b',
                      color: mode === m ? '#f8fafc' : '#94a3b8',
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {m === 'fast' ? 'Fast Draft' : 'HQ Master'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 11, color: '#94a3b8', marginBottom: 6 }}>
                Timeline Range
              </label>
              <div style={{ display: 'flex', gap: 6 }}>
                {(['full', 'inOut'] as const).map((r) => (
                  <button
                    key={r}
                    type="button"
                    onClick={() => setRange(r)}
                    disabled={isRunning}
                    style={{
                      flex: 1,
                      padding: '7px 10px',
                      borderRadius: 7,
                      border: '1px solid',
                      borderColor: range === r ? '#2563eb' : '#1f2430',
                      background: range === r ? 'rgba(37, 99, 235, 0.2)' : '#09090b',
                      color: range === r ? '#f8fafc' : '#94a3b8',
                      fontSize: 12,
                      fontWeight: 600,
                      cursor: 'pointer',
                    }}
                  >
                    {r === 'full' ? 'Full' : 'In / Out'}
                  </button>
                ))}
              </div>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: 11, color: '#94a3b8', marginBottom: 6 }}>
                Caption Sidecar
              </label>
              <div style={{ display: 'flex', gap: 6 }}>
                {(['none', 'srt', 'vtt'] as const).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => setCaptionSidecar(fmt)}
                    disabled={isRunning}
                    style={{
                      flex: 1,
                      padding: '7px 8px',
                      borderRadius: 7,
                      border: '1px solid',
                      borderColor: captionSidecar === fmt ? '#2563eb' : '#1f2430',
                      background: captionSidecar === fmt ? 'rgba(37, 99, 235, 0.2)' : '#09090b',
                      color: captionSidecar === fmt ? '#f8fafc' : '#94a3b8',
                      fontSize: 12,
                      fontWeight: 600,
                      textTransform: 'uppercase',
                      cursor: 'pointer',
                    }}
                  >
                    {fmt}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* Filename & Audio Normalization */}
          <div style={{ display: 'grid', gridTemplateColumns: '1fr auto', gap: 12, alignItems: 'end' }}>
            <div>
              <label htmlFor="cut-v2-export-filename" style={{ display: 'block', fontSize: 11, color: '#94a3b8', marginBottom: 6 }}>
                Filename
              </label>
              <input
                id="cut-v2-export-filename"
                type="text"
                value={filename}
                onChange={(e) => setFilename(e.target.value)}
                disabled={isRunning}
                style={{
                  width: '100%',
                  boxSizing: 'border-box',
                  padding: '8px 10px',
                  borderRadius: 8,
                  border: '1px solid #1f2430',
                  background: '#09090b',
                  color: '#f8fafc',
                  fontSize: 13,
                }}
              />
            </div>

            <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#cbd5e1', paddingBottom: 8, cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={normalizeAudio}
                onChange={(e) => setNormalizeAudio(e.target.checked)}
                disabled={isRunning}
              />
              Normalize ({targetLufs} LUFS)
            </label>
          </div>

          {/* Plan Summary */}
          <div
            style={{
              background: '#09090b',
              border: '1px solid #1f2430',
              borderRadius: 10,
              padding: '12px 14px',
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(120px, 1fr))',
              gap: 10,
              fontSize: 12,
            }}
          >
            <div>
              <div style={{ color: '#64748b', fontSize: 11 }}>Estimated Size</div>
              <div style={{ fontWeight: 700, fontSize: 14, color: '#f8fafc' }} data-testid="export-estimated-size">
                {formatBytes(plan.estimatedBytes)}
              </div>
            </div>
            <div>
              <div style={{ color: '#64748b', fontSize: 11 }}>Duration</div>
              <div style={{ fontWeight: 600 }}>{plan.durationSec.toFixed(2)} s</div>
            </div>
            <div>
              <div style={{ color: '#64748b', fontSize: 11 }}>Frames</div>
              <div style={{ fontWeight: 600 }}>{plan.frameCount.toLocaleString()}</div>
            </div>
            <div>
              <div style={{ color: '#64748b', fontSize: 11 }}>Codecs</div>
              <div style={{ fontWeight: 600, fontFamily: 'monospace', fontSize: 11 }}>
                {plan.videoCodec ? `${plan.videoCodec} / ` : ''}
                {plan.audioCodec}
              </div>
            </div>
          </div>

          {/* Validation Issues */}
          {!validation.valid && (
            <div
              role="alert"
              style={{
                background: 'rgba(239, 68, 68, 0.12)',
                border: '1px solid rgba(239, 68, 68, 0.35)',
                borderRadius: 8,
                padding: '10px 12px',
                fontSize: 12,
                color: '#fca5a5',
                display: 'flex',
                flexDirection: 'column',
                gap: 4,
              }}
            >
              {validation.errors.map((err) => (
                <div key={`${err.code}-${err.field}`} style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                  <AlertTriangle size={14} />
                  <span>{err.message}</span>
                </div>
              ))}
            </div>
          )}

          {/* Progress Bar */}
          {progress && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, color: '#cbd5e1' }}>
                <span>
                  Phase: <strong>{progress.phase}</strong> ({Math.round(progress.percent)}%)
                </span>
                <span>ETA: {formatEta(progress.etaMs)}</span>
              </div>
              <div style={{ height: 7, borderRadius: 999, background: '#09090b', border: '1px solid #1f2430', overflow: 'hidden' }}>
                <div
                  style={{
                    width: `${progress.percent}%`,
                    height: '100%',
                    background: progress.phase === 'cancelled' || progress.phase === 'error' ? '#ef4444' : '#2563eb',
                    transition: 'width 100ms linear',
                  }}
                />
              </div>
            </div>
          )}

          {errorMsg && (
            <div style={{ fontSize: 12, color: '#fca5a5' }}>{errorMsg}</div>
          )}

          {/* Result Downloads */}
          {result && (
            <div
              style={{
                background: 'rgba(34, 197, 94, 0.1)',
                border: '1px solid rgba(34, 197, 94, 0.3)',
                borderRadius: 10,
                padding: '10px 12px',
                display: 'flex',
                flexWrap: 'wrap',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: 10,
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 12, color: '#86efac' }}>
                <CheckCircle2 size={16} />
                <span>Ready: {result.filename}</span>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  onClick={() => triggerDownload(result.mediaBlob, result.filename)}
                  style={{
                    padding: '6px 10px',
                    borderRadius: 7,
                    border: '1px solid #1f2430',
                    background: '#09090b',
                    color: '#f8fafc',
                    fontSize: 12,
                    fontWeight: 600,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 6,
                    cursor: 'pointer',
                  }}
                >
                  <Download size={13} /> Media
                </button>
                {result.sidecar && (
                  <button
                    type="button"
                    onClick={() => triggerDownload(result.sidecar!.blob, result.sidecar!.filename)}
                    style={{
                      padding: '6px 10px',
                      borderRadius: 7,
                      border: '1px solid #2563eb',
                      background: 'rgba(37, 99, 235, 0.2)',
                      color: '#f8fafc',
                      fontSize: 12,
                      fontWeight: 600,
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 6,
                      cursor: 'pointer',
                    }}
                  >
                    <Download size={13} /> {result.sidecar.format.toUpperCase()}
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div
          style={{
            display: 'flex',
            justifyContent: 'flex-end',
            gap: 10,
            padding: '12px 18px',
            borderTop: '1px solid #1f2430',
          }}
        >
          {isRunning ? (
            <button
              type="button"
              onClick={handleCancel}
              style={{
                padding: '8px 16px',
                borderRadius: 8,
                border: '1px solid rgba(239, 68, 68, 0.5)',
                background: 'rgba(239, 68, 68, 0.16)',
                color: '#fca5a5',
                fontSize: 13,
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Cancel Export
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={onClose}
                style={{
                  padding: '8px 14px',
                  borderRadius: 8,
                  border: '1px solid #1f2430',
                  background: '#09090b',
                  color: '#cbd5e1',
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                Close
              </button>
              <button
                type="button"
                disabled={!validation.valid}
                onClick={handleStart}
                style={{
                  padding: '8px 18px',
                  borderRadius: 8,
                  border: '1px solid #2563eb',
                  background: validation.valid ? '#2563eb' : '#1e293b',
                  color: '#ffffff',
                  fontSize: 13,
                  fontWeight: 600,
                  cursor: validation.valid ? 'pointer' : 'not-allowed',
                  opacity: validation.valid ? 1 : 0.6,
                }}
              >
                Start Export
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
