import { useEffect, useState } from 'react';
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
} from 'lucide-react';
import {
  formatFileBytes,
  mimeToExt,
  type ExportMime,
  type ResamplingQuality,
} from './types';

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

function renderScaledBlob(
  source: HTMLCanvasElement,
  targetW: number,
  targetH: number,
  mime: ExportMime,
  quality: number,
  resampling: ResamplingQuality,
): Promise<Blob | null> {
  return new Promise((resolve) => {
    const out = document.createElement('canvas');
    out.width = Math.max(1, Math.round(targetW));
    out.height = Math.max(1, Math.round(targetH));
    const ctx = out.getContext('2d');
    if (!ctx) {
      resolve(null);
      return;
    }
    if (mime === 'image/jpeg') {
      // JPEG has no alpha channel: composite over clean white background
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, out.width, out.height);
    }
    ctx.imageSmoothingEnabled = resampling === 'smooth';
    if (resampling === 'smooth') {
      ctx.imageSmoothingQuality = 'high';
    }
    ctx.drawImage(source, 0, 0, out.width, out.height);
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
  const [tab, setTab] = useState<'resize' | 'export'>(initialTab);
  const [widthInput, setWidthInput] = useState(docWidth);
  const [heightInput, setHeightInput] = useState(docHeight);
  const [lockAspect, setLockAspect] = useState(true);
  const [scalePreset, setScalePreset] = useState<number | null>(1);
  const [resampling, setResampling] = useState<ResamplingQuality>(exportResampling);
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
  }, [open, gradedCanvas, widthInput, heightInput, exportFormat, exportQuality, resampling]);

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
    );
    if (!blob) return;
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = buildFileName();
    a.click();
    URL.revokeObjectURL(url);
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
