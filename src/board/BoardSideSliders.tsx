import { useCallback, useRef, useState } from 'react';
import { Pipette, Undo2, Redo2 } from 'lucide-react';

const QUICK_SWATCHES = [
  '#0f172a',
  '#ffffff',
  '#ef4444',
  '#f97316',
  '#f59e0b',
  '#22c55e',
  '#06b6d4',
  '#2563eb',
  '#7c3aed',
  '#ec4899',
];

interface VerticalSliderProps {
  id: string;
  label: string;
  min: number;
  max: number;
  value: number;
  readout: string;
  previewDiameter?: number;
  onChange: (next: number) => void;
}

function VerticalEdgeSlider({
  id,
  label,
  min,
  max,
  value,
  readout,
  previewDiameter,
  onChange,
}: VerticalSliderProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const ratio = Math.max(0, Math.min(1, (value - min) / (max - min)));

  const updateFromClientY = useCallback(
    (clientY: number) => {
      const rect = trackRef.current?.getBoundingClientRect();
      if (!rect || rect.height <= 0) return;
      // Top = max, Bottom = min (Procreate convention)
      const norm = 1 - Math.max(0, Math.min(1, (clientY - rect.top) / rect.height));
      const next = Math.round(min + norm * (max - min));
      onChange(Math.max(min, Math.min(max, next)));
    },
    [min, max, onChange],
  );

  return (
    <div
      id={id}
      ref={trackRef}
      className={`procreate-vslider ${dragging ? 'dragging' : ''}`}
      role="slider"
      tabIndex={0}
      aria-label={label}
      aria-orientation="vertical"
      aria-valuemin={min}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={readout}
      onPointerDown={(e) => {
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        setDragging(true);
        updateFromClientY(e.clientY);
      }}
      onPointerMove={(e) => {
        if (!dragging) return;
        e.stopPropagation();
        updateFromClientY(e.clientY);
      }}
      onPointerUp={(e) => {
        if (!dragging) return;
        e.stopPropagation();
        if (e.currentTarget.hasPointerCapture(e.pointerId)) {
          e.currentTarget.releasePointerCapture(e.pointerId);
        }
        setDragging(false);
      }}
      onPointerCancel={() => setDragging(false)}
      onKeyDown={(e) => {
        const step = e.shiftKey ? 10 : 2;
        if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
          e.preventDefault();
          onChange(Math.min(max, value + step));
        } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
          e.preventDefault();
          onChange(Math.max(min, value - step));
        }
      }}
      title={`${label}: ${readout}`}
    >
      <div className="procreate-vslider-track">
        <div
          className="procreate-vslider-fill"
          style={{ height: `${Math.round(ratio * 100)}%` }}
        />
        <div
          className="procreate-vslider-thumb"
          style={{ bottom: `calc(${ratio * 100}% - 7px)` }}
        />
      </div>

      {/* Live Readout Bubble while dragging (also shown on focus) */}
      <div
        className={`procreate-vslider-readout ${dragging ? 'visible' : ''}`}
        style={{ bottom: `calc(${ratio * 100}% - 13px)` }}
      >
        {previewDiameter !== undefined && (
          <span
            className="procreate-vslider-dot"
            style={{
              width: Math.max(4, Math.min(20, previewDiameter * 0.25)),
              height: Math.max(4, Math.min(20, previewDiameter * 0.25)),
            }}
          />
        )}
        <span className="mono">{readout}</span>
      </div>
    </div>
  );
}

interface BoardSideSlidersProps {
  brushSize: number;
  brushOpacity: number; // 1 - 100
  brushColor: string;
  eyedropperActive: boolean;
  canUndo: boolean;
  canRedo: boolean;
  onChangeSize: (size: number) => void;
  onChangeOpacity: (opacityPercent: number) => void;
  onChangeColor: (hex: string) => void;
  onToggleEyedropper: () => void;
  onUndo: () => void;
  onRedo: () => void;
}

export function BoardSideSliders({
  brushSize,
  brushOpacity,
  brushColor,
  eyedropperActive,
  canUndo,
  canRedo,
  onChangeSize,
  onChangeOpacity,
  onChangeColor,
  onToggleEyedropper,
  onUndo,
  onRedo,
}: BoardSideSlidersProps) {
  const [quickPickerOpen, setQuickPickerOpen] = useState(false);

  return (
    <aside
      id="board-procreate-side-sliders"
      className="procreate-side-rail"
      aria-label="Brush Size, Opacity, Eyedropper, and Undo/Redo"
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Top Vertical Slider: Brush Size */}
      <VerticalEdgeSlider
        id="board-brush-size-slider"
        label="Brush Size"
        min={2}
        max={160}
        value={brushSize}
        readout={`${brushSize}px`}
        previewDiameter={brushSize}
        onChange={onChangeSize}
      />

      {/* Middle Square Button: Eyedropper / Color Picker Toggle */}
      <div className="procreate-eyedropper-wrap">
        <button
          id="board-eyedropper-toggle-btn"
          type="button"
          className={`procreate-square-btn ${eyedropperActive ? 'active' : ''}`}
          onClick={() => {
            onToggleEyedropper();
            setQuickPickerOpen((v) => !v);
          }}
          title="Eyedropper & Quick Color Picker (I)"
          aria-pressed={eyedropperActive}
        >
          <Pipette size={14} />
          <span
            className="procreate-color-indicator"
            style={{ background: brushColor }}
          />
        </button>

        {quickPickerOpen && (
          <div
            id="board-quick-color-popover"
            className="procreate-quick-color-pop"
            role="dialog"
            aria-label="Quick Color Picker"
          >
            <div className="procreate-quick-color-head">
              <span>{eyedropperActive ? 'Click canvas to sample' : 'Brush Color'}</span>
              <input
                type="color"
                value={brushColor}
                onChange={(e) => onChangeColor(e.target.value)}
                aria-label="Custom brush color"
                className="procreate-native-color"
              />
            </div>
            <div className="procreate-swatch-grid">
              {QUICK_SWATCHES.map((swatch) => (
                <button
                  key={swatch}
                  type="button"
                  className={`procreate-swatch-btn ${
                    brushColor.toLowerCase() === swatch.toLowerCase() ? 'selected' : ''
                  }`}
                  style={{ background: swatch }}
                  onClick={() => {
                    onChangeColor(swatch);
                    setQuickPickerOpen(false);
                  }}
                  title={swatch}
                  aria-label={`Select color ${swatch}`}
                />
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Bottom Vertical Slider: Brush Opacity */}
      <VerticalEdgeSlider
        id="board-brush-opacity-slider"
        label="Brush Opacity"
        min={5}
        max={100}
        value={brushOpacity}
        readout={`${brushOpacity}%`}
        onChange={onChangeOpacity}
      />

      {/* Undo / Redo Quick Tap Buttons right beneath the sliders */}
      <div className="procreate-undo-stack">
        <button
          id="board-side-undo-btn"
          type="button"
          className="procreate-tap-btn"
          onClick={onUndo}
          disabled={!canUndo}
          title="Undo (Ctrl+Z)"
          aria-label="Undo"
        >
          <Undo2 size={15} />
        </button>
        <button
          id="board-side-redo-btn"
          type="button"
          className="procreate-tap-btn"
          onClick={onRedo}
          disabled={!canRedo}
          title="Redo (Ctrl+Shift+Z)"
          aria-label="Redo"
        >
          <Redo2 size={15} />
        </button>
      </div>
    </aside>
  );
}
