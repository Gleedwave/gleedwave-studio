import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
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
  Film,
  Sparkles,
  Maximize2,
  Spline,
} from 'lucide-react';
import { formatBytes } from './canvasStorage';
import {
  renderPagesToPdfBlob,
  renderPageToBlob,
  triggerBlobDownload,
} from './renderer';
import { exportCanvasPageToMp4 } from './videoExporter';
import {
  SMART_RESIZE_PRESETS,
  batchExportCanvasSmartResizes,
  type SmartResizePreset,
} from '../../utils/smartResize';
import type {
  CanvasDocument,
  CanvasLayer,
  CanvasPageData,
  ExportFormat,
  ExportSettings,
} from './types';

function countOutlinableLayers(layers: CanvasLayer[]): number {
  let count = 0;
  for (const l of layers) {
    if (l.locked || !l.visible) continue;
    if (l.kind === 'text' && Boolean(l.text?.trim())) count += 1;
    else if (l.kind === 'shape' && (Boolean(l.circularBadge) || Boolean(l.interlockingMonogram))) {
      count += 1;
    }
  }
  return count;
}

interface ExportModalProps {
  open: boolean;
  onClose: () => void;
  initialFormat?: ExportFormat;
  projectName: string;
  doc: CanvasDocument;
  pages: CanvasPageData[];
  activePage: CanvasPageData;
  onConvertPageToOutlines?: () => Promise<{
    convertedCount: number;
    missingFonts: string[];
    message: string;
  }>;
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
  onConvertPageToOutlines,
}: ExportModalProps) {
  const navigate = useNavigate();
  const [settings, setSettings] = useState<ExportSettings>({
    format: initialFormat,
    scale: 2,
    quality: 0.92,
    transparentBg: activePage.background.mode === 'transparent',
    scope: 'current',
  });
  const [outlineOnSvgExport, setOutlineOnSvgExport] = useState(false);
  const [outliningBusy, setOutliningBusy] = useState(false);
  const [outlineNotice, setOutlineNotice] = useState<{
    tone: 'success' | 'warn' | 'info';
    text: string;
  } | null>(null);
  const [estimate, setEstimate] = useState<{ key: string; bytes: number } | null>(null);
  const [exporting, setExporting] = useState(false);
  const [mp4Progress, setMp4Progress] = useState(0);
  const [mp4Status, setMp4Status] = useState<string | null>(null);
  const [lastMp4Blob, setLastMp4Blob] = useState<Blob | null>(null);
  const [exportSuccess, setExportSuccess] = useState<string | null>(null);
  const [smartPresets, setSmartPresets] = useState<SmartResizePreset['id'][]>([
    '1x1',
    '4x5',
    '9x16',
    '16x9',
  ]);
  const [batchExporting, setBatchExporting] = useState(false);
  const [driveState, setDriveState] = useState<
    'idle' | 'uploading' | 'done' | 'error' | 'unconfigured'
  >('idle');
  const [driveMessage, setDriveMessage] = useState<string | null>(null);

  const outlinableCount = countOutlinableLayers(activePage.layers);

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
      if (settings.format === 'mp4') {
        const dur = activePage.durationSec || 5;
        if (!cancelled) setEstimate({ key: estimateKey, bytes: Math.round(dur * 420_000) });
        return;
      }
      // Keep size estimates lightweight so opening the modal does not eagerly load resvg WASM
      void renderPageToBlob(activePage, { ...settings, useResvg: false }).then(({ blob }) => {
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
    (projectName.trim() || 'gleedwave-design')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '') || 'gleedwave-design';

  const targetPages = settings.scope === 'all' ? pages : [activePage];

  const handleConvertAllToOutlines = async () => {
    if (!onConvertPageToOutlines || outliningBusy) return;
    setOutliningBusy(true);
    setOutlineNotice(null);
    try {
      const res = await onConvertPageToOutlines();
      setOutlineNotice({
        tone:
          res.convertedCount > 0 && res.missingFonts.length === 0
            ? 'success'
            : res.missingFonts.length > 0
              ? 'warn'
              : 'info',
        text: res.message,
      });
    } catch {
      setOutlineNotice({
        tone: 'warn',
        text: 'Could not convert text to outlines. Check that the active font is available locally.',
      });
    } finally {
      setOutliningBusy(false);
    }
  };

  const handleDownload = async () => {
    setExporting(true);
    setExportSuccess(null);
    setMp4Status(null);
    setOutlineNotice(null);
    try {
      if (settings.format === 'json') {
        const blob = new Blob([JSON.stringify(doc, null, 2)], {
          type: 'application/json;charset=utf-8',
        });
        triggerBlobDownload(blob, `${slug}.design.json`);
        setExportSuccess(`Exported full project JSON (${pages.length} ${pages.length === 1 ? 'page' : 'pages'}).`);
        return;
      }

      if (settings.format === 'mp4') {
        const { blob, durationSec } = await exportCanvasPageToMp4({
          page: activePage,
          fps: 24,
          maxSide: settings.scale >= 2 ? 1080 : 720,
          onStatus: (m) => setMp4Status(m),
          onProgress: (p) => setMp4Progress(p),
        });
        setLastMp4Blob(blob);
        triggerBlobDownload(blob, `${slug}.mp4`);
        setExportSuccess(
          `Rendered ${durationSec}s MP4 video locally via ffmpeg.wasm (${formatBytes(blob.size)}).`,
        );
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

      let lastEngine: 'resvg-wasm' | 'canvas-fallback' | undefined;
      let lastFontCount = 0;
      const missingOutlineFonts = new Set<string>();

      for (let i = 0; i < targetPages.length; i += 1) {
        let p = targetPages[i];
        if (settings.format === 'svg' && outlineOnSvgExport && countOutlinableLayers(p.layers) > 0) {
          const { convertPageTextToOutlines } = await import('../../design/textToPath');
          const outlined = await convertPageTextToOutlines(p);
          p = outlined.page;
          for (const mf of outlined.missingFonts) missingOutlineFonts.add(mf);
        }
        const { blob, ext, engine, fontBuffersLoaded } = await renderPageToBlob(p, settings);
        lastEngine = engine;
        lastFontCount = fontBuffersLoaded ?? 0;
        const suffix = targetPages.length > 1 ? `-page-${i + 1}` : '';
        triggerBlobDownload(blob, `${slug}${suffix}.${ext}`);
      }

      if (missingOutlineFonts.size > 0) {
        setOutlineNotice({
          tone: 'warn',
          text: `Some fonts were not bundled locally and remained live text: ${Array.from(missingOutlineFonts).join(', ')}.`,
        });
      }

      const engineTag =
        settings.format === 'png'
          ? lastEngine === 'resvg-wasm'
            ? ` · resvg-wasm${lastFontCount > 0 ? ` (${lastFontCount} fonts)` : ''}`
            : ' · canvas fallback'
          : settings.format === 'svg' && outlineOnSvgExport
            ? ' · outlined paths'
            : '';

      setExportSuccess(
        `Exported ${targetPages.length} ${targetPages.length === 1 ? 'page' : 'pages'} as ${settings.format.toUpperCase()} (${settings.format === 'svg' ? 'Vector' : `${settings.scale}×`}${engineTag}).`,
      );
    } catch (err) {
      setMp4Status(
        err instanceof Error ? err.message : 'Export failed.',
      );
    } finally {
      setExporting(false);
    }
  };

  const handleSmartBatchExport = async () => {
    if (smartPresets.length === 0) return;
    setBatchExporting(true);
    setExportSuccess(null);
    try {
      const fmt =
        settings.format === 'jpg' || settings.format === 'webp' ? settings.format : 'png';
      const count = await batchExportCanvasSmartResizes(
        activePage,
        projectName,
        smartPresets,
        fmt,
        settings.quality,
      );
      setExportSuccess(
        `Smart-resized & downloaded ${count} format variants (${smartPresets.join(', ')}) as ${fmt.toUpperCase()}.`,
      );
    } finally {
      setBatchExporting(false);
    }
  };

  const handlePostToShowcase = async () => {
    let mp4Blob = lastMp4Blob;
    if (!mp4Blob) {
      setExporting(true);
      try {
        const res = await exportCanvasPageToMp4({
          page: activePage,
          fps: 24,
          maxSide: 1080,
          onStatus: (m) => setMp4Status(m),
          onProgress: (p) => setMp4Progress(p),
        });
        mp4Blob = res.blob;
        setLastMp4Blob(mp4Blob);
      } catch (err) {
        setMp4Status(
          err instanceof Error
            ? err.message
            : 'Render an MP4 first or open Showcase to upload directly.',
        );
        setExporting(false);
        return;
      } finally {
        setExporting(false);
      }
    }

    const mp4File = new File([mp4Blob], `${slug}.mp4`, { type: 'video/mp4' });
    onClose();
    navigate('/showcase', {
      state: {
        showcaseDraft: {
          title: projectName || 'Design Motion Video',
          file: mp4File,
          projectJson: JSON.stringify(doc),
          tags: 'design,motion,studio',
        },
      },
    });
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
      form.append('projectName', projectName || 'Gleedwave Design');
      form.append('source', 'studio.gleedwave.ai/design');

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
  const outW =
    isVectorOrJson || settings.format === 'mp4'
      ? activePage.width
      : Math.round(activePage.width * settings.scale);
  const outH =
    isVectorOrJson || settings.format === 'mp4'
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
              {settings.format === 'mp4' ? (
                <Film size={18} />
              ) : settings.format === 'svg' || settings.format === 'json' ? (
                <FileCode2 size={18} />
              ) : settings.format === 'pdf' ? (
                <FileText size={18} />
              ) : (
                <FileImage size={18} />
              )}
            </div>
            <div>
              <h2 id="canvas-export-modal-title">Export &amp; Share Design</h2>
              <p>
                {outW}×{outH}px · {targetPages.length}{' '}
                {targetPages.length === 1 ? 'page' : 'pages'}
                {settings.format === 'mp4' ? ` · ${activePage.durationSec || 5}s motion` : ''}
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
            <div className="cnv-seg-7">
              {(['png', 'jpg', 'webp', 'svg', 'pdf', 'mp4', 'json'] as ExportFormat[]).map((fmt) => (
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

          {!isVectorOrJson && settings.format !== 'mp4' && (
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

          {settings.format === 'svg' && outlinableCount > 0 && (
            <label className="cnv-pop-check">
              <input
                id="canvas-export-outline-svg-chk"
                type="checkbox"
                checked={outlineOnSvgExport}
                onChange={(e) => setOutlineOnSvgExport(e.target.checked)}
              />
              <span>Outline text &amp; circular seals on SVG export (font-independent)</span>
            </label>
          )}

          {onConvertPageToOutlines && outlinableCount > 0 && settings.format !== 'json' && (
            <div className="cnv-smart-batch-box">
              <div className="cnv-smart-batch-head">
                <span>
                  <Spline size={12} style={{ display: 'inline', verticalAlign: '-1px' }} />{' '}
                  Vector Outlines ({outlinableCount}{' '}
                  {outlinableCount === 1 ? 'text/seal layer' : 'text/seal layers'})
                </span>
                <button
                  id="canvas-export-convert-outlines-btn"
                  type="button"
                  className="btn btn-sm"
                  disabled={outliningBusy || exporting}
                  onClick={() => void handleConvertAllToOutlines()}
                >
                  {outliningBusy ? (
                    <Loader2 size={12} className="spin" />
                  ) : (
                    <Spline size={12} />
                  )}
                  Convert to Outlines
                </button>
              </div>
              <p className="cnv-export-outline-hint">
                Bakes text, arcs, and circular seals into pure SVG paths so logos render identically
                on any system without the font installed (undoable).
              </p>
            </div>
          )}

          {outlineNotice && (
            <div className={`cnv-export-notice ${outlineNotice.tone}`} id="canvas-export-outline-notice">
              {outlineNotice.tone === 'success' ? (
                <CheckCircle2 size={15} />
              ) : (
                <AlertCircle size={15} />
              )}
              <span>{outlineNotice.text}</span>
            </div>
          )}

          {/* Smart Resize Multi-Format Batch Export */}
          {settings.format !== 'json' && settings.format !== 'mp4' && (
            <div className="cnv-smart-batch-box">
              <div className="cnv-smart-batch-head">
                <span>
                  <Maximize2 size={12} style={{ display: 'inline', verticalAlign: '-1px' }} />{' '}
                  Smart Resize Batch Export
                </span>
                <button
                  id="canvas-smart-batch-btn"
                  type="button"
                  className="btn btn-sm"
                  disabled={batchExporting || smartPresets.length === 0}
                  onClick={() => void handleSmartBatchExport()}
                >
                  {batchExporting ? <Loader2 size={12} className="spin" /> : <Download size={12} />}
                  Export {smartPresets.length} sizes
                </button>
              </div>
              <div className="cnv-smart-batch-chips">
                {SMART_RESIZE_PRESETS.map((p) => {
                  const on = smartPresets.includes(p.id);
                  return (
                    <button
                      key={p.id}
                      type="button"
                      className={`cnv-filter-pill ${on ? 'active' : ''}`}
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
          )}

          {settings.format === 'mp4' && mp4Status && (
            <div className="cnv-export-notice info">
              {exporting ? <Loader2 size={14} className="spin" /> : <Film size={14} />}
              <span>
                {mp4Status} {exporting ? `(${mp4Progress}%)` : ''}
              </span>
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
          <div style={{ display: 'flex', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
            <button
              id="canvas-post-showcase-btn"
              type="button"
              className="btn btn-sm"
              onClick={() => void handlePostToShowcase()}
              disabled={exporting}
              title="Render MP4 and publish to Showcase feed with remixable project.json"
            >
              <Sparkles size={13} /> Post to Showcase
            </button>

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
              {DRIVE_API_URL ? 'Drive' : 'Connect Drive'}
            </button>
            <a
              href="https://drive.gleedwave.ai"
              target="_blank"
              rel="noopener noreferrer"
              className="cnv-drive-link"
            >
              <ExternalLink size={11} />
            </a>
          </div>

          <button
            id="canvas-confirm-export-btn"
            type="button"
            className="btn btn-sm btn-accent"
            onClick={() => void handleDownload()}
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
