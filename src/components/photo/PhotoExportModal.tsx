import { useState } from 'react';
import { Download, FileJson, FolderOpen, X } from 'lucide-react';
import type { ExportMime } from './types';

interface PhotoExportModalProps {
  open: boolean;
  docWidth: number;
  docHeight: number;
  exportQuality: number;
  onClose: () => void;
  onChangeQuality: (quality: number) => void;
  onExport: (options: { mime: ExportMime; quality: number; scale: 1 | 2 | 3 }) => void;
  onSaveJson: () => void;
  onLoadJsonClick: () => void;
}

export function PhotoExportModal({
  open,
  docWidth,
  docHeight,
  exportQuality,
  onClose,
  onChangeQuality,
  onExport,
  onSaveJson,
  onLoadJsonClick,
}: PhotoExportModalProps) {
  const [mime, setMime] = useState<ExportMime>('image/png');
  const [scale, setScale] = useState<1 | 2 | 3>(1);

  if (!open) return null;

  return (
    <div
      className="photo-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Export photo"
      onClick={onClose}
    >
      <div className="photo-modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="photo-modal-header">
          <h3>Export &amp; Share</h3>
          <button
            type="button"
            className="photo-icon-mini"
            onClick={onClose}
            aria-label="Close export modal"
          >
            <X size={15} />
          </button>
        </div>

        <div className="photo-modal-body">
          <div className="photo-field-stack">
            <span className="photo-section-label">Format</span>
            <div className="photo-seg-3">
              {(
                [
                  { id: 'image/png', label: 'PNG' },
                  { id: 'image/jpeg', label: 'JPEG' },
                  { id: 'image/webp', label: 'WebP' },
                ] as const
              ).map((fmt) => (
                <button
                  key={fmt.id}
                  id={`photo-export-fmt-${fmt.label.toLowerCase()}`}
                  type="button"
                  className={mime === fmt.id ? 'active' : ''}
                  onClick={() => setMime(fmt.id)}
                >
                  {fmt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="photo-field-stack">
            <span className="photo-section-label">Resolution Scale</span>
            <div className="photo-seg-3">
              {([1, 2, 3] as const).map((s) => (
                <button
                  key={s}
                  id={`photo-export-scale-${s}x`}
                  type="button"
                  className={scale === s ? 'active' : ''}
                  onClick={() => setScale(s)}
                >
                  {s}× ({docWidth * s}×{docHeight * s})
                </button>
              ))}
            </div>
          </div>

          {mime !== 'image/png' && (
            <div className="photo-slider-row">
              <div className="photo-slider-head">
                <span>Quality</span>
                <span className="photo-slider-val mono">
                  {Math.round(exportQuality * 100)}%
                </span>
              </div>
              <input
                id="photo-export-quality-slider"
                type="range"
                min={0.4}
                max={1}
                step={0.02}
                value={exportQuality}
                onChange={(e) => onChangeQuality(Number(e.target.value))}
                className="photo-range"
              />
            </div>
          )}

          <button
            id="photo-export-confirm-btn"
            type="button"
            className="photo-prop-btn primary full"
            onClick={() => {
              onExport({ mime, quality: exportQuality, scale });
              onClose();
            }}
          >
            <Download size={14} /> Download{' '}
            {mime === 'image/png' ? 'PNG' : mime === 'image/jpeg' ? 'JPEG' : 'WebP'} (
            {docWidth * scale}×{docHeight * scale}px)
          </button>

          <div className="photo-modal-divider" />

          <div className="photo-grid-2">
            <button
              id="photo-export-save-json"
              type="button"
              className="photo-prop-btn"
              onClick={() => {
                onSaveJson();
                onClose();
              }}
            >
              <FileJson size={13} /> Save Project JSON
            </button>
            <button
              id="photo-export-load-json"
              type="button"
              className="photo-prop-btn"
              onClick={() => {
                onLoadJsonClick();
                onClose();
              }}
            >
              <FolderOpen size={13} /> Load Project JSON
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
