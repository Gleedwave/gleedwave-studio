import { useEffect, useState } from 'react';
import {
  Download,
  CloudUpload,
  X,
  CheckCircle2,
  Loader2,
  ExternalLink,
  AlertCircle,
  FileImage,
  FileCode2,
  FileText,
} from 'lucide-react';
import { formatBytes } from './canvasStorage';
import {
  renderPagesToPdfBlob,
  renderPageToBlob,
  triggerBlobDownload,
} from './renderer';
import type {
  CanvasDocument,
  CanvasPageData,
  ExportFormat,
  ExportSettings,
} from './types';

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  initialFormat?: ExportFormat;
  projectName: string;
  doc: CanvasDocument;
  pages: CanvasPageData[];
  activePage: CanvasPageData;
}

const DRIVE_API_URL = (import.meta.env.VITE_DRIVE_API_URL as string | undefined)?.trim() ?? '';

export function ExportModal({
  open,
  onClose,
  initialFormat = 'png',
  projectName,
  doc,
  pages,
  activePage,
}: ExportModalProps) {
  const [settings, setSettings] = useState<ExportSettings>({
    format: initialFormat,
    scale: 2,
    quality: 0.92,
    transparentBg: false,
    scope: 'current',
  });
  const [estimate, setEstimate] = useState<{ key: string; bytes: number } | null>(null);
  const [exporting, setExporting] = useState(false);
  const [exportSuccess, setExportSuccess] = useState<string | null>(null);
  const [driveState, setDriveState] = useState<
    'idle' | 'uploading' | 'done' | 'error' | 'unconfigured'
  >('idle');
  const [driveMessage, setDriveMessage] = useState<string | null>(null);

  const estimateKey = `${activePage.id}:${activePage.width}x${activePage.height}:${activePage.layers.length}:${pages.length}:${settings.format}:${settings.scale}:${settings.quality}:${settings.transparentBg}:${settings.scope}`;

  const updateSettings = (updater: (prev: ExportSettings) => ExportSettings) => {
    setSettings(updater);
    setExportSuccess(null);
    setDriveState('idle');
    setDriveMessage(null);
  };

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const timer = window.setTimeout(() => {
      if (settings.format === 'json') {
        const bytes = new Blob([JSON.stringify(doc, null, 2)]).size;
        if (!cancelled) setEstimate({ key: estimateKey, bytes });
        return;
      }
      void renderPageToBlob(activePage, settings).then(({ blob }) => {
        if (cancelled) return;
        const multiplier = settings.scope === 'all' ? pages.length : 1;
        setEstimate({ key: estimateKey, bytes: blob.size * multiplier });
      });
    }, 120);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [open, activePage, pages.length, settings, estimateKey, doc]);

  const estimating = !estimate || estimate.key !== estimateKey;
  const estimatedBytes = estimate && estimate.key === estimateKey ? estimate.bytes : null;

  if (!open) return null;

  const slug =
    (projectName.trim() || 'gleedwave-canvas')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'gleedwave-canvas';

  const targetPages = settings.scope === 'all' ? pages : [activePage];

  const handleDownload = async () => {
    setExporting(true);
    setExportSuccess(null);
    try {
      if (settings.format === 'json') {
        const blob = new Blob([JSON.stringify(doc, null, 2)], {
          type: 'application/json;charset=utf-8',
        });
        triggerBlobDownload(blob, `${slug}.canvas.json`);
        setExportSuccess(`Exported full project JSON (${pages.length} ${pages.length === 1 ? 'page' : 'pages'}).`);
        return;
      }

      if (settings.format === 'pdf') {
        const blob = await renderPagesToPdfBlob(targetPages, settings.scale);
        triggerBlobDownload(blob, `${slug}.pdf`);
        setExportSuccess(
          `Exported ${targetPages.length}-page PDF (${settings.scale}×).`,
        );
        return;
      }

      for (let i = 0; i < targetPages.length; i += 1) {
        const p = targetPages[i];
        const { blob, ext } = await renderPageToBlob(p, settings);
        const suffix = targetPages.length > 1 ? `-page-${i + 1}` : '';
        triggerBlobDownload(blob, `${slug}${suffix}.${ext}`);
      }
      setExportSuccess(
        `Exported ${targetPages.length} ${targetPages.length === 1 ? 'page' : 'pages'} as ${settings.format.toUpperCase()} (${settings.format === 'svg' ? 'Vector' : `${settings.scale}×`}).`,
      );
    } finally {
      setExporting(false);
    }
  };

  const handleSendToDrive = async () => {
    if (!DRIVE_API_URL) {
      setDriveState('unconfigured');
      setDriveMessage(
        'Set VITE_DRIVE_API_URL to connect your Cloudflare R2 Drive bucket for one-click cloud saves.',
      );
      return;
    }

    setDriveState('uploading');
    setDriveMessage(null);
    try {
      const { blob, ext } = await renderPageToBlob(activePage, settings);
      const form = new FormData();
      form.append('file', blob, `${slug}.${ext}`);
      form.append('projectName', projectName || 'Gleedwave Canvas');
      form.append('source', 'studio.gleedwave.ai/canvas');

      const res = await fetch(`${DRIVE_API_URL.replace(/\/$/, '')}/upload`, {
        method: 'POST',
        body: form,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      setDriveState('done');
      setDriveMessage(`Saved ${slug}.${ext} to Gleedwave Drive R2.`);
    } catch (err) {
      setDriveState('error');
      setDriveMessage(
        `Drive upload failed (${err instanceof Error ? err.message : 'network error'}). Download locally instead.`,
      );
    }
  };

  const isVectorOrJson = settings.format === 'svg' || settings.format === 'json';
  const outW = isVectorOrJson
    ? activePage.width
    : Math.round(activePage.width * settings.scale);
  const outH = isVectorOrJson
    ? activePage.height
    : Math.round(activePage.height * settings.scale);

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="canvas-export-modal-title"
      onClick={onClose}
    >
      <div className="cnv-export-modal" onClick={(e) => e.stopPropagation()}>
        <div className="cnv-export-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="cnv-export-icon-badge">
              {settings.format === 'svg' || settings.format === 'json' ? (
                <FileCode2 size={18} />
              ) : settings.format === 'pdf' ? (
                <FileText size={18} />
              ) : (
                <FileImage size={18} />
              )}
            </div>
            <div>
              <h2 id="canvas-export-modal-title">Export & Share Design</h2>
              <p>
                {outW}×{outH}px · {targetPages.length}{' '}
                {targetPages.length === 1 ? 'page' : 'pages'}
              </p>
            </div>
          </div>
          <button
            id="canvas-export-close-btn"
            type="button"
            className="cnv-icon-btn"
            onClick={onClose}
            aria-label="Close export modal"
          >
            <X size={16} />
          </button>
        </div>

        <div className="cnv-export-body">
          <div className="cnv-export-field">
            <label>Format</label>
            <div className="cnv-seg-6">
              {(['png', 'jpg', 'webp', 'svg', 'pdf', 'json'] as ExportFormat[]).map((fmt) => (
                <button
                  key={fmt}
                  id={`canvas-export-fmt-${fmt}`}
                  type="button"
                  className={`cnv-seg-btn ${settings.format === fmt ? 'active' : ''}`}
                  onClick={() => updateSettings((prev) => ({ ...prev, format: fmt }))}
                >
                  {fmt.toUpperCase()}
                </button>
              ))}
            </div>
          </div>

          {!isVectorOrJson && (
            <div className="cnv-export-field">
              <label>Resolution Scale</label>
              <div className="cnv-seg-3">
                {([1, 2, 3] as const).map((sc) => (
                  <button
                    key={sc}
                    id={`canvas-export-scale-${sc}x`}
                    type="button"
                    className={`cnv-seg-btn ${settings.scale === sc ? 'active' : ''}`}
                    onClick={() => updateSettings((prev) => ({ ...prev, scale: sc }))}
                  >
                    {sc}× ({Math.round(activePage.width * sc)}×{Math.round(activePage.height * sc)})
                  </button>
                ))}
              </div>
            </div>
          )}

          {(settings.format === 'jpg' || settings.format === 'webp') && (
            <label className="cnv-slider-row">
              <div className="cnv-slider-head">
                <span>Compression Quality</span>
                <span className="mono">{Math.round(settings.quality * 100)}%</span>
              </div>
              <input
                type="range"
                min={0.5}
                max={1}
                step={0.02}
                value={settings.quality}
                onChange={(e) =>
                  updateSettings((prev) => ({ ...prev, quality: Number(e.target.value) }))
                }
              />
            </label>
          )}

          {(settings.format === 'png' || settings.format === 'svg') && (
            <label className="cnv-pop-check">
              <input
                id="canvas-export-transparent-chk"
                type="checkbox"
                checked={settings.transparentBg}
                onChange={(e) =>
                  updateSettings((prev) => ({ ...prev, transparentBg: e.target.checked }))
                }
              />
              <span>Transparent background (omit page fill)</span>
            </label>
          )}

          {pages.length > 1 && settings.format !== 'json' && (
            <div className="cnv-export-field">
              <label>Pages</label>
              <div className="cnv-seg-2">
                <button
                  type="button"
                  className={`cnv-seg-btn ${settings.scope === 'current' ? 'active' : ''}`}
                  onClick={() => updateSettings((prev) => ({ ...prev, scope: 'current' }))}
                >
                  Current Page ({activePage.name})
                </button>
                <button
                  type="button"
                  className={`cnv-seg-btn ${settings.scope === 'all' ? 'active' : ''}`}
                  onClick={() => updateSettings((prev) => ({ ...prev, scope: 'all' }))}
                >
                  All Pages ({pages.length})
                </button>
              </div>
            </div>
          )}

          <div className="cnv-export-estimate">
            <span>Estimated file size</span>
            <strong className="mono" id="canvas-export-size-readout">
              {estimating
                ? 'Calculating…'
                : estimatedBytes !== null
                  ? `~${formatBytes(estimatedBytes)}`
                  : '—'}
            </strong>
          </div>

          {exportSuccess && (
            <div className="cnv-export-notice success">
              <CheckCircle2 size={15} />
              <span>{exportSuccess}</span>
            </div>
          )}

          {driveMessage && (
            <div
              className={`cnv-export-notice ${driveState === 'done' ? 'success' : driveState === 'error' ? 'warn' : 'info'}`}
            >
              {driveState === 'done' ? (
                <CheckCircle2 size={15} />
              ) : (
                <AlertCircle size={15} />
              )}
              <span>{driveMessage}</span>
            </div>
          )}
        </div>

        <div className="cnv-export-foot">
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <button
              id="canvas-send-drive-btn"
              type="button"
              className="btn btn-sm"
              onClick={handleSendToDrive}
              disabled={driveState === 'uploading'}
            >
              {driveState === 'uploading' ? (
                <Loader2 size={14} className="spin" />
              ) : (
                <CloudUpload size={14} />
              )}
              {DRIVE_API_URL ? 'Save to Drive' : 'Connect Drive R2'}
            </button>
            <a
              href="https://drive.gleedwave.ai"
              target="_blank"
              rel="noopener noreferrer"
              className="cnv-drive-link"
            >
              Drive <ExternalLink size={11} />
            </a>
          </div>

          <button
            id="canvas-confirm-export-btn"
            type="button"
            className="btn btn-sm btn-accent"
            onClick={handleDownload}
            disabled={exporting}
          >
            {exporting ? <Loader2 size={14} className="spin" /> : <Download size={14} />}
            Download {settings.format.toUpperCase()}
          </button>
        </div>
      </div>
    </div>
  );
}
