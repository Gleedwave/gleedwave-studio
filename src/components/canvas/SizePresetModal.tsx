import { useState } from 'react';
import { X, Maximize2, Check } from 'lucide-react';
import { CANVAS_SIZE_PRESETS, type CanvasSizePreset } from './types';

interface SizePresetModalProps {
  open: boolean;
  onClose: () => void;
  currentWidth: number;
  currentHeight: number;
  onApplySize: (width: number, height: number, scaleLayers: boolean) => void;
}

export function SizePresetModal({
  open,
  onClose,
  currentWidth,
  currentHeight,
  onApplySize,
}: SizePresetModalProps) {
  const [customW, setCustomW] = useState(currentWidth);
  const [customH, setCustomH] = useState(currentHeight);
  const [scaleLayers, setScaleLayers] = useState(true);

  if (!open) return null;

  const handleSelectPreset = (p: CanvasSizePreset) => {
    setCustomW(p.width);
    setCustomH(p.height);
    onApplySize(p.width, p.height, scaleLayers);
    onClose();
  };

  const handleApplyCustom = () => {
    const w = Math.max(120, Math.min(4096, Math.round(customW || 1080)));
    const h = Math.max(120, Math.min(4096, Math.round(customH || 1080)));
    onApplySize(w, h, scaleLayers);
    onClose();
  };

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-labelledby="canvas-size-modal-title"
      onClick={onClose}
    >
      <div className="cnv-export-modal size-modal" onClick={(e) => e.stopPropagation()}>
        <div className="cnv-export-head">
          <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
            <div className="cnv-export-icon-badge">
              <Maximize2 size={17} />
            </div>
            <div>
              <h2 id="canvas-size-modal-title">Design Size &amp; Presets</h2>
              <p>Choose a social, video, print, or deck dimension — or set custom px.</p>
            </div>
          </div>
          <button
            type="button"
            className="cnv-icon-btn"
            onClick={onClose}
            aria-label="Close resize modal"
          >
            <X size={16} />
          </button>
        </div>

        <div className="cnv-export-body">
          <div className="cnv-size-custom-row">
            <label>
              <span>Width (px)</span>
              <input
                id="canvas-custom-w-input"
                type="number"
                min={120}
                max={4096}
                className="mono"
                value={customW}
                onChange={(e) => setCustomW(Number(e.target.value))}
              />
            </label>
            <span className="cnv-size-times">×</span>
            <label>
              <span>Height (px)</span>
              <input
                id="canvas-custom-h-input"
                type="number"
                min={120}
                max={4096}
                className="mono"
                value={customH}
                onChange={(e) => setCustomH(Number(e.target.value))}
              />
            </label>
            <button
              id="canvas-apply-custom-size-btn"
              type="button"
              className="btn btn-sm btn-accent"
              onClick={handleApplyCustom}
            >
              Apply
            </button>
          </div>

          <label className="cnv-pop-check">
            <input
              type="checkbox"
              checked={scaleLayers}
              onChange={(e) => setScaleLayers(e.target.checked)}
            />
            <span>Proportionally scale & recenter existing layers to fit new size</span>
          </label>

          <div className="cnv-preset-grid">
            {CANVAS_SIZE_PRESETS.map((p) => {
              const isCurrent = p.width === currentWidth && p.height === currentHeight;
              return (
                <button
                  key={p.id}
                  id={`canvas-size-${p.id}`}
                  type="button"
                  className={`cnv-preset-card ${isCurrent ? 'active' : ''}`}
                  onClick={() => handleSelectPreset(p)}
                >
                  <div className="cnv-preset-top">
                    <span className="cnv-preset-cat">{p.category}</span>
                    {isCurrent && <Check size={12} />}
                  </div>
                  <strong>{p.label}</strong>
                  <span className="mono cnv-preset-dim">
                    {p.width} × {p.height} px
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
