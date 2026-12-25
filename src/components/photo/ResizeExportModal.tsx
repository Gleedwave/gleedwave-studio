import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  X,
  Download,
  CloudUpload,
  Lock,
  Unlock,
  Maximize2,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Sparkles,
} from 'lucide-react';
import {
  formatFileBytes,
  mimeToExt,
  type ExportMime,
  type ResamplingQuality,
} from './types';
import {
  useSharedBrandKit,
  type SharedBrandKit,
} from '../../utils/brandKitStore';
import {
  SMART_RESIZE_PRESETS,
  batchExportPhotoSmartResizes,
  type SmartResizePreset,
} from '../../utils/smartResize';

interface ResizeExportModalProps {
  open: boolean;
  initialTab: 'resize' | 'export';
  onClose: () => void;
  projectName: string;
  docWidth: number;
  docHeight: number;
  gradedCanvas: HTMLCanvasElement | null;
  exportFormat: ExportMime;
  exportQuality: number;
  exportResampling: ResamplingQuality;
  onExportSettingsChange: (patch: {
    exportFormat?: ExportMime;
    exportQuality?: number;
    exportResampling?: ResamplingQuality;
  }) => void;
  onApplyDocumentResize: (width: number, height: number, quality: ResamplingQuality) => Promise<void>;
}

function loadWatermarkImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

async function renderScaledBlob(
  source: HTMLCanvasElement,
  targetW: number,
  targetH: number,
  mime: ExportMime,
  quality: number,
  resampling: ResamplingQuality,
  watermarkKit?: SharedBrandKit | null,
): Promise<Blob | null> {
  const out = document.createElement('canvas');
  out.width = Math.max(1, Math.round(targetW));
  out.height = Math.max(1, Math.round(targetH));
  const ctx = out.getContext('2d');
  if (!ctx) return null;

  if (mime === 'image/jpeg') {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, out.width, out.height);
  }
  ctx.imageSmoothingEnabled = resampling === 'smooth';
  if (resampling === 'smooth') {
    ctx.imageSmoothingQuality = 'high';
  }
  ctx.drawImage(source, 0, 0, out.width, out.height);

  if (watermarkKit) {
    const wm = watermarkKit.watermarkDefaults;
    const pad = Math.round(Math.min(out.width, out.height) * 0.04);
    const wmSrc = watermarkKit.assets.watermark || watermarkKit.assets.logoLight;
    ctx.save();
    ctx.globalAlpha = Math.max(0.1, Math.min(1, wm.opacity));

    if (wmSrc) {
      const img = await loadWatermarkImage(wmSrc);
      if (img && img.naturalWidth > 0) {
        const w = Math.max(36, Math.round(out.width * wm.scale));
        const h = Math.max(16, Math.round((w * img.naturalHeight) / img.naturalWidth));
        const x =
          wm.position === 'top-left' || wm.position === 'bottom-left'
            ? pad
            : wm.position === 'center'
              ? Math.round((out.width - w) / 2)
              : out.width - w - pad;
        const y =
          wm.position === 'top-left' || wm.position === 'top-right'
            ? pad
            : wm.position === 'center'
              ? Math.round((out.height - h) / 2)
              : out.height - h - pad;
        ctx.drawImage(img, x, y, w, h);
      }
    } else {
      const fontSize = Math.max(14, Math.round(out.width * wm.scale * 0.22));
      ctx.font = `700 ${fontSize}px ${watermarkKit.fonts.mono}`;
      const label = watermarkKit.name.toUpperCase();
      const metrics = ctx.measureText(label);
      const bw = Math.round(metrics.width + fontSize * 1.1);
      const bh = Math.round(fontSize * 1.7);
      const x =
        wm.position === 'top-left' || wm.position === 'bottom-left'
          ? pad
          : wm.position === 'center'
            ? Math.round((out.width - bw) / 2)
            : out.width - bw - pad;
      const y =
        wm.position === 'top-left' || wm.position === 'top-right'
          ? pad
          : wm.position === 'center'
            ? Math.round((out.height - bh) / 2)
            : out.height - bh - pad;
      ctx.fillStyle = watermarkKit.colors.secondary;
      ctx.fillRect(x, y, bw, bh);
      ctx.fillStyle = '#ffffff';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, x + Math.round(fontSize * 0.55), y + bh / 2);
    }
    ctx.restore();
  }

  return await new Promise((resolve) => {
    out.toBlob(
      (blob) => resolve(blob),
      mime,
      mime === 'image/png' ? undefined : quality,
    );
  });
}

export function ResizeExportModal({
  open,
  initialTab,
  onClose,
  projectName,
  docWidth,
  docHeight,
  gradedCanvas,
  exportFormat,
  exportQuality,
  exportResampling,
  onExportSettingsChange,
  onApplyDocumentResize,
}: ResizeExportModalProps) {
  const { activeKit } = useSharedBrandKit();
  const [tab, setTab] = useState<'resize' | 'export'>(initialTab);
  const [widthInput, setWidthInput] = useState(docWidth);
  const [heightInput, setHeightInput] = useState(docHeight);
  const [lockAspect, setLockAspect] = useState(true);
  const [scalePreset, setScalePreset] = useState<number | null>(1);
  const [resampling, setResampling] = useState<ResamplingQuality>(exportResampling);
  const [applyBrandWatermark, setApplyBrandWatermark] = useState(false);
  const [smartPresets, setSmartPresets] = useState<SmartResizePreset['id'][]>([
    '1x1',
    '4x5',
    '9x16',
    '16x9',
  ]);
  const [busyBatch, setBusyBatch] = useState(false);
  const [estimatedBytes, setEstimatedBytes] = useState<number | null>(null);
  const [busyResize, setBusyResize] = useState(false);
  const [driveState, setDriveState] = useState<'idle' | 'uploading' | 'done' | 'error' | 'unconfigured'>('idle');
  const [driveMessage, setDriveMessage] = useState<string>('');

  const driveApiUrl = (import.meta.env.VITE_DRIVE_API_URL as string | undefined)?.trim() || '';

  // Live estimated file size calculation for Export tab
  useEffect(() => {
    if (!open || !gradedCanvas) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      void renderScaledBlob(
        gradedCanvas,
        widthInput,
        heightInput,
        exportFormat,
        exportQuality,
        resampling,
        applyBrandWatermark ? activeKit : null,
      ).then((blob) => {
        if (!cancelled) {
          setEstimatedBytes(blob ? blob.size : null);
        }
      });
    }, 150);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [
    open,
    gradedCanvas,
    widthInput,
    heightInput,
    exportFormat,
    exportQuality,
    resampling,
    applyBrandWatermark,
    activeKit,
  ]);

  if (!open) return null;

  const aspect = docWidth / Math.max(1, docHeight);

  const handleWidthChange = (nextW: number) => {
    const safeW = Math.max(16, Math.min(8192, Math.round(nextW) || 16));
    setWidthInput(safeW);
    setScalePreset(null);
    if (lockAspect) {
      setHeightInput(Math.max(16, Math.round(safeW / aspect)));
    }
  };

  const handleHeightChange = (nextH: number) => {
    const safeH = Math.max(16, Math.min(8192, Math.round(nextH) || 16));
    setHeightInput(safeH);
    setScalePreset(null);
    if (lockAspect) {
      setWidthInput(Math.max(16, Math.round(safeH * aspect)));
    }
  };

  const applyScalePreset = (scale: number) => {
    setScalePreset(scale);
    setWidthInput(Math.max(16, Math.round(docWidth * scale)));
    setHeightInput(Math.max(16, Math.round(docHeight * scale)));
  };

  const handleApplyResize = async () => {
    setBusyResize(true);
    try {
      await onApplyDocumentResize(widthInput, heightInput, resampling);
      onExportSettingsChange({ exportResampling: resampling });
      onClose();
    } finally {
      setBusyResize(false);
    }
  };

  const buildFileName = () => {
    const slug = (projectName.trim() || 'gleedwave-photo')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '');
    return `${slug || 'gleedwave-photo'}.${mimeToExt(exportFormat)}`;
  };

  const handleDownload = async () => {
    if (!gradedCanvas) return;
    const blob = await renderScaledBlob(
      gradedCanvas,
      widthInput,
      heightInput,
      exportFormat,
      exportQuality,
      resampling,
      applyBrandWatermark ? activeKit : null,
    );
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = buildFileName();
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSmartResizeBatch = async () => {
    if (!gradedCanvas || smartPresets.length === 0) return;
    setBusyBatch(true);
    try {
      await batchExportPhotoSmartResizes(
        gradedCanvas,
        projectName,
        smartPresets,
        exportFormat,
        exportQuality,
      );
    } finally {
      setBusyBatch(false);
    }
  };

  const handleSendToDrive = async () => {
    if (!driveApiUrl) {
      setDriveState('unconfigured');
      setDriveMessage(
        'Connect Drive R2 — set VITE_DRIVE_API_URL in your Cloudflare Pages environment to enable one-click R2 uploads.',
      );
      return;
    }
    if (!gradedCanvas) return;
    setDriveState('uploading');
    setDriveMessage('Uploading to Gleedwave Drive…');
    try {
      const blob = await renderScaledBlob(
        gradedCanvas,
        widthInput,
        heightInput,
        exportFormat,
        exportQuality,
        resampling,
        applyBrandWatermark ? activeKit : null,
      );
      if (!blob) throw new Error('Unable to encode image blob');
      const form = new FormData();
      form.append('file', blob, buildFileName());
      form.append('source', 'studio.gleedwave.ai/photo');
      const endpoint = `${driveApiUrl.replace(/\/$/, '')}/upload`;
      const res = await fetch(endpoint, { method: 'POST', body: form });
      if (!res.ok) throw new Error(`Drive upload failed (${res.status})`);
      setDriveState('done');
      setDriveMessage(`Uploaded ${buildFileName()} (${formatFileBytes(blob.size)}) to Drive.`);
    } catch (err) {
      setDriveState('error');
      setDriveMessage(err instanceof Error ? err.message : 'Drive upload failed.');
    }
  };

  return (
    <div
      className="photo-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="photo-resize-export-title"
      onClick={onClose}
    >
      <div className="photo-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="photo-modal-header">
          <div className="photo-modal-title-wrap">
            <Maximize2 size={16} color="#3b82f6" />
            <h2 id="photo-resize-export-title">Image Resize &amp; Export</h2>
          </div>
          <button
            id="photo-modal-close-btn"
            type="button"
            className="photo-icon-mini"
            onClick={onClose}
            aria-label="Close resize and export dialog"
          >
            <X size={16} />
          </button>
        </div>

        <div className="photo-modal-tabs" role="tablist">
          <button
            id="photo-tab-export"
            type="button"
            role="tab"
            aria-selected={tab === 'export'}
            className={`photo-modal-tab ${tab === 'export' ? 'active' : ''}`}
            onClick={() => setTab('export')}
          >
            Export &amp; Drive
          </button>
          <button
            id="photo-tab-resize"
            type="button"
            role="tab"
            aria-selected={tab === 'resize'}
            className={`photo-modal-tab ${tab === 'resize' ? 'active' : ''}`}
            onClick={() => setTab('resize')}
          >
            Resize Document
          </button>
        </div>

        {/* Shared Dimensions, Scale Presets & Resampling Controls */}
        <div className="photo-modal-section">
          <div className="photo-modal-row-head">
            <span>Dimensions (px)</span>
            <span className="mono photo-muted-txt">
              Current: {docWidth} × {docHeight}
            </span>
          </div>

          <div className="photo-dim-inputs">
            <label className="photo-dim-field">
              <span>Width</span>
              <input
                id="photo-resize-width"
                type="number"
                min={16}
                max={8192}
                value={widthInput}
                onChange={(e) => handleWidthChange(Number(e.target.value))}
                className="mono"
              />
            </label>

            <button
              id="photo-resize-lock-btn"
              type="button"
              className={`photo-lock-aspect-btn ${lockAspect ? 'active' : ''}`}
              onClick={() => setLockAspect((v) => !v)}
              title={lockAspect ? 'Aspect ratio locked' : 'Aspect ratio unlocked'}
              aria-label="Toggle aspect ratio lock"
            >
              {lockAspect ? <Lock size={14} /> : <Unlock size={14} />}
            </button>

            <label className="photo-dim-field">
              <span>Height</span>
              <input
                id="photo-resize-height"
                type="number"
                min={16}
                max={8192}
                value={heightInput}
                onChange={(e) => handleHeightChange(Number(e.target.value))}
                className="mono"
              />
            </label>
          </div>

          <div className="photo-scale-row">
            <span className="photo-muted-txt">DPI / Scale</span>
            <div className="photo-seg-row">
              {[0.5, 1, 2].map((s) => (
                <button
                  key={s}
                  id={`photo-scale-${String(s).replace('.', '-')}`}
                  type="button"
                  className={`photo-opt-pill ${scalePreset === s ? 'active' : ''}`}
                  onClick={() => applyScalePreset(s)}
                >
                  {s}×
                </button>
              ))}
            </div>
          </div>

          <div className="photo-scale-row">
            <span className="photo-muted-txt">Resampling</span>
            <div className="photo-seg-row">
              {(
                [
                  ['smooth', 'Smooth'],
                  ['pixelated', 'Pixelated'],
                ] as const
              ).map(([q, label]) => (
                <button
                  key={q}
                  id={`photo-resample-${q}`}
                  type="button"
                  className={`photo-opt-pill ${resampling === q ? 'active' : ''}`}
                  onClick={() => {
                    setResampling(q);
                    onExportSettingsChange({ exportResampling: q });
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {tab === 'export' ? (
          <>
            <div className="photo-modal-section">
              <div className="photo-modal-row-head">
                <span>Format</span>
                <span className="mono photo-est-badge" id="photo-estimated-size">
                  Est. {formatFileBytes(estimatedBytes)}
                </span>
              </div>

              <div className="photo-format-grid">
                {(
                  [
                    ['image/png', 'PNG', 'Lossless · Alpha'],
                    ['image/jpeg', 'JPG', 'Compact · Photo'],
                    ['image/webp', 'WebP', 'Modern · Web'],
                  ] as [ExportMime, string, string][]
                ).map(([mime, label, sub]) => (
                  <button
                    key={mime}
                    id={`photo-export-fmt-${label.toLowerCase()}`}
                    type="button"
                    className={`photo-fmt-card ${exportFormat === mime ? 'active' : ''}`}
                    onClick={() => onExportSettingsChange({ exportFormat: mime })}
                  >
                    <strong>{label}</strong>
                    <span>{sub}</span>
                  </button>
                ))}
              </div>

              {exportFormat !== 'image/png' && (
                <div className="photo-adj-row" style={{ marginTop: 6 }}>
                  <div className="photo-adj-label-row">
                    <span>Quality</span>
                    <span className="mono photo-adj-val modified">
                      {Math.round(exportQuality * 100)}%
                    </span>
                  </div>
                  <input
                    id="photo-export-quality-slider"
                    type="range"
                    className="photo-range"
                    min={0.1}
                    max={1}
                    step={0.05}
                    value={exportQuality}
                    onChange={(e) =>
                      onExportSettingsChange({ exportQuality: Number(e.target.value) })
                    }
                  />
                </div>
              )}
              {/* Shared Brand Kit Watermark Defaults */}
              {activeKit && (
                <div className="photo-brand-wm-box">
                  <label className="photo-brand-wm-check">
                    <input
                      id="photo-apply-brand-wm"
                      type="checkbox"
                      checked={applyBrandWatermark}
                      onChange={(e) => setApplyBrandWatermark(e.target.checked)}
                    />
                    <span>
                      <Sparkles size={12} style={{ display: 'inline', verticalAlign: '-1px' }} />{' '}
                      Apply Brand Watermark ({activeKit.name} ·{' '}
                      {activeKit.watermarkDefaults.position} ·{' '}
                      {Math.round(activeKit.watermarkDefaults.opacity * 100)}%)
                    </span>
                  </label>
                  <Link to="/brand-kit" className="photo-brand-wm-link" onClick={onClose}>
                    Edit Kit
                  </Link>
                </div>
              )}

              {/* Smart Resize Multi-Format Batch Export */}
              <div className="photo-brand-wm-box" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}>
                  <span style={{ fontSize: '0.74rem', fontWeight: 600 }}>
                    Smart Resize Batch (4:5, 9:16, 16:9, 1:1)
                  </span>
                  <button
                    id="photo-smart-batch-btn"
                    type="button"
                    className="photo-opt-pill active"
                    disabled={busyBatch || smartPresets.length === 0}
                    onClick={() => void handleSmartResizeBatch()}
                  >
                    {busyBatch ? 'Exporting…' : `Export ${smartPresets.length} sizes`}
                  </button>
                </div>
                <div className="photo-seg-row">
                  {SMART_RESIZE_PRESETS.map((p) => {
                    const active = smartPresets.includes(p.id);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        className={`photo-opt-pill ${active ? 'active' : ''}`}
                        onClick={() =>
                          setSmartPresets((prev) =>
                            prev.includes(p.id)
                              ? prev.filter((x) => x !== p.id)
                              : [...prev, p.id],
                          )
                        }
                      >
                        {p.aspect}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            {driveState !== 'idle' && (
              <div
                id="photo-drive-status"
                className={`photo-drive-banner state-${driveState}`}
              >
                {driveState === 'uploading' && <Loader2 size={14} className="spin" />}
                {driveState === 'done' && <CheckCircle2 size={14} />}
                {(driveState === 'error' || driveState === 'unconfigured') && (
                  <AlertCircle size={14} />
                )}
                <span>{driveMessage}</span>
              </div>
            )}

            <div className="photo-modal-footer">
              <button
                id="photo-send-drive-btn"
                type="button"
                className="photo-opt-btn"
                onClick={() => void handleSendToDrive()}
                disabled={driveState === 'uploading'}
              >
                <CloudUpload size={14} />
                {driveApiUrl ? 'Send to Drive' : 'Send to Drive (Connect Drive R2)'}
              </button>

              <button
                id="photo-download-export-btn"
                type="button"
                className="photo-opt-btn primary"
                onClick={() => void handleDownload()}
              >
                <Download size={14} />
                Export {mimeToExt(exportFormat).toUpperCase()}
              </button>
            </div>
          </>
        ) : (
          <div className="photo-modal-footer">
            <span className="photo-muted-txt" style={{ fontSize: '0.74rem' }}>
              Resizes all layers &amp; canvas cleanly (undoable).
            </span>
            <button
              id="photo-apply-resize-btn"
              type="button"
              className="photo-opt-btn primary"
              onClick={() => void handleApplyResize()}
              disabled={busyResize}
            >
              {busyResize ? <Loader2 size={14} className="spin" /> : <Maximize2 size={14} />}
              Apply Resize ({widthInput} × {heightInput})
            </button>
          </div>
        )}
      </div>
    </div>
  );
}
