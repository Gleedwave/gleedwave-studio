import { useRef, useState, type DragEvent } from 'react';
import {
  Archive,
  Check,
  ImagePlus,
  Loader2,
  Plus,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  processPhotoBatchToZip,
  type BatchImageFormat,
  type BatchResizeMode,
  type PhotoBatchItemInput,
  type PhotoBatchResult,
} from '../../utils/photoBatchZip';
import { useSharedBrandKit } from '../../utils/brandKitStore';

interface PhotoBatchModalProps {
  open: boolean;
  onClose: () => void;
  onExportCurrentPhotoFile: () => Promise<File | null>;
}

function formatKb(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function PhotoBatchModal({
  open,
  onClose,
  onExportCurrentPhotoFile,
}: PhotoBatchModalProps) {
  const { activeKit } = useSharedBrandKit();
  const [items, setItems] = useState<PhotoBatchItemInput[]>([]);
  const [format, setFormat] = useState<BatchImageFormat>('image/webp');
  const [quality, setQuality] = useState(0.86);
  const [resizeMode, setResizeMode] = useState<BatchResizeMode>('max');
  const [maxWidth, setMaxWidth] = useState(1920);
  const [maxHeight, setMaxHeight] = useState(1920);
  const [percent, setPercent] = useState(75);
  const [applyBrandWatermark, setApplyBrandWatermark] = useState(false);
  const [filenamePrefix, setFilenamePrefix] = useState('studio-');
  const [dragActive, setDragActive] = useState(false);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number; name: string } | null>(
    null,
  );
  const [lastResult, setLastResult] = useState<PhotoBatchResult | null>(null);
  const fileRef = useRef<HTMLInputElement | null>(null);

  if (!open) return null;

  const appendFiles = (list: FileList | File[]) => {
    const incoming = Array.from(list).filter((f) => f.type.startsWith('image/'));
    if (incoming.length === 0) return;
    setItems((prev) => [
      ...prev,
      ...incoming.map((file, idx) => ({
        id: `batch-${Date.now().toString(36)}-${idx}-${Math.random().toString(36).slice(2, 5)}`,
        file,
        name: file.name,
        sizeBytes: file.size,
      })),
    ]);
    setLastResult(null);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragActive(false);
    if (e.dataTransfer.files?.length) {
      appendFiles(e.dataTransfer.files);
    }
  };

  const handleAddCurrent = async () => {
    const file = await onExportCurrentPhotoFile();
    if (file) appendFiles([file]);
  };

  const handleRunZip = async () => {
    if (items.length === 0 || busy) return;
    setBusy(true);
    setLastResult(null);
    try {
      const res = await processPhotoBatchToZip(
        items,
        {
          format,
          quality,
          resizeMode,
          maxWidth,
          maxHeight,
          percent,
          applyBrandWatermark,
          filenamePrefix,
        },
        (done, total, name) => setProgress({ done, total, name }),
      );
      setLastResult(res);
      const url = URL.createObjectURL(res.zipBlob);
      const a = document.createElement('a');
      a.href = url;
      a.download = res.zipFilename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  return (
    <div
      className="photo-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Batch Export and Resize"
      onClick={onClose}
    >
      <div
        id="photo-batch-drawer"
        className="photo-batch-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="photo-batch-head">
          <div className="photo-batch-title">
            <Archive size={17} />
            <div>
              <h3>Batch Export &amp; Resize (.ZIP)</h3>
              <p>Convert, resize, watermark &amp; download multiple images client-side.</p>
            </div>
          </div>
          <button
            id="photo-batch-close-btn"
            type="button"
            className="studio-icon-btn"
            onClick={onClose}
            aria-label="Close Batch Export"
          >
            <X size={16} />
          </button>
        </header>

        <div className="photo-batch-body">
          {/* Multi-file Dropzone */}
          <input
            ref={fileRef}
            id="photo-batch-file-input"
            type="file"
            accept="image/*"
            multiple
            style={{ display: 'none' }}
            onChange={(e) => {
              if (e.target.files?.length) appendFiles(e.target.files);
              e.target.value = '';
            }}
          />
          <div
            id="photo-batch-dropzone"
            className={`photo-batch-dropzone ${dragActive ? 'active' : ''}`}
            onClick={() => fileRef.current?.click()}
            onDragOver={(e) => {
              e.preventDefault();
              setDragActive(true);
            }}
            onDragLeave={() => setDragActive(false)}
            onDrop={handleDrop}
          >
            <ImagePlus size={22} />
            <div>
              <strong>Drop multiple images here or click to browse</strong>
              <span>PNG, JPG, WebP, AVIF · 100% browser processing</span>
            </div>
            <button
              id="photo-batch-add-current-btn"
              type="button"
              className="brain-ghost-btn"
              onClick={(e) => {
                e.stopPropagation();
                void handleAddCurrent();
              }}
            >
              <Plus size={13} /> Add Current Photo
            </button>
          </div>

          {/* Controls Grid */}
          <div className="photo-batch-controls">
            <label className="bk-field">
              <span className="bk-label">Format</span>
              <select
                id="photo-batch-format"
                className="brain-select"
                value={format}
                onChange={(e) => setFormat(e.target.value as BatchImageFormat)}
              >
                <option value="image/webp">WebP (Best compression)</option>
                <option value="image/png">PNG (Lossless / Alpha)</option>
                <option value="image/jpeg">JPG (Universal)</option>
              </select>
            </label>

            <label className="bk-field">
              <span className="bk-label">
                Quality ({Math.round(quality * 100)}%)
              </span>
              <input
                id="photo-batch-quality"
                type="range"
                min={0.4}
                max={1}
                step={0.02}
                disabled={format === 'image/png'}
                value={quality}
                onChange={(e) => setQuality(Number(e.target.value))}
              />
            </label>

            <label className="bk-field">
              <span className="bk-label">Resize Mode</span>
              <select
                id="photo-batch-resize-mode"
                className="brain-select"
                value={resizeMode}
                onChange={(e) => setResizeMode(e.target.value as BatchResizeMode)}
              >
                <option value="max">Max Width / Height (Fit)</option>
                <option value="exact-1080">Exact 1080×1080 (Square)</option>
                <option value="exact-1920">Exact 1920×1080 (16:9 HD)</option>
                <option value="percent">Scale Percentage (%)</option>
              </select>
            </label>

            <label className="bk-field">
              <span className="bk-label">Filename Prefix</span>
              <input
                id="photo-batch-prefix"
                type="text"
                className="brain-input"
                value={filenamePrefix}
                placeholder="studio-"
                onChange={(e) => setFilenamePrefix(e.target.value)}
              />
            </label>
          </div>

          {resizeMode === 'max' && (
            <div className="photo-batch-subrow">
              <label className="bk-field">
                <span className="bk-label">Max Width (px)</span>
                <input
                  type="number"
                  className="brain-input mono"
                  min={64}
                  max={8192}
                  value={maxWidth}
                  onChange={(e) => setMaxWidth(Number(e.target.value) || 1920)}
                />
              </label>
              <label className="bk-field">
                <span className="bk-label">Max Height (px)</span>
                <input
                  type="number"
                  className="brain-input mono"
                  min={64}
                  max={8192}
                  value={maxHeight}
                  onChange={(e) => setMaxHeight(Number(e.target.value) || 1920)}
                />
              </label>
            </div>
          )}

          {resizeMode === 'percent' && (
            <label className="bk-field">
              <span className="bk-label">Scale Percentage ({percent}%)</span>
              <input
                type="range"
                min={10}
                max={200}
                step={5}
                value={percent}
                onChange={(e) => setPercent(Number(e.target.value))}
              />
            </label>
          )}

          {/* Active Brand Kit Watermark Option */}
          <label className="photo-brand-wm-box" htmlFor="photo-batch-wm-toggle">
            <span className="photo-brand-wm-check">
              <input
                id="photo-batch-wm-toggle"
                type="checkbox"
                checked={applyBrandWatermark}
                onChange={(e) => setApplyBrandWatermark(e.target.checked)}
              />
              <Sparkles size={14} />
              <span>
                Stamp Active Brand Kit watermark (
                <strong>{activeKit?.name ?? 'Gleedwave Core'}</strong> ·{' '}
                {activeKit?.watermarkDefaults.position ?? 'bottom-right'} ·{' '}
                {Math.round((activeKit?.watermarkDefaults.opacity ?? 0.72) * 100)}%)
              </span>
            </span>
          </label>

          {/* Queue List */}
          {items.length > 0 && (
            <div className="photo-batch-queue">
              <div className="bk-row-head">
                <span className="bk-label">Queued Images ({items.length})</span>
                <button
                  type="button"
                  className="brain-ghost-btn"
                  onClick={() => setItems([])}
                >
                  Clear All
                </button>
              </div>
              <div className="photo-batch-list">
                {items.map((item) => (
                  <div key={item.id} className="photo-batch-item">
                    <span className="photo-batch-item-name" title={item.name}>
                      {item.name}
                    </span>
                    <span className="photo-batch-item-size mono">
                      {formatKb(item.sizeBytes)}
                    </span>
                    <button
                      type="button"
                      className="studio-icon-btn"
                      onClick={() =>
                        setItems((prev) => prev.filter((x) => x.id !== item.id))
                      }
                      aria-label={`Remove ${item.name}`}
                    >
                      <Trash2 size={12} />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {lastResult && (
            <div className="bk-notice" role="status">
              <Check size={14} />
              <span>
                Downloaded <strong>{lastResult.zipFilename}</strong> (
                {lastResult.processedCount} files ·{' '}
                {formatKb(lastResult.originalTotalBytes)} →{' '}
                {formatKb(lastResult.outputTotalBytes)})
              </span>
            </div>
          )}
        </div>

        <footer className="photo-batch-foot">
          <span className="photo-batch-foot-note">
            {progress
              ? `Processing ${progress.done}/${progress.total}: ${progress.name}`
              : 'All images are encoded locally and bundled into one .ZIP.'}
          </span>
          <button
            id="photo-batch-run-zip-btn"
            type="button"
            className="brain-primary-btn"
            disabled={items.length === 0 || busy}
            onClick={() => void handleRunZip()}
          >
            {busy ? (
              <>
                <Loader2 size={14} className="spin" /> Zipping…
              </>
            ) : (
              <>
                <Archive size={14} /> Export {items.length || ''} as .ZIP
              </>
            )}
          </button>
        </footer>
      </div>
    </div>
  );
}
