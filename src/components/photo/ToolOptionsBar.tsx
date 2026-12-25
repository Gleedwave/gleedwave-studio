import {
  Check,
  X,
  FlipHorizontal2,
  FlipVertical2,
  RotateCw,
  RotateCcw,
  AlignLeft,
  AlignCenter,
  AlignRight,
} from 'lucide-react';
import type {
  BrushSettings,
  CropAspectPreset,
  CropRect,
  PhotoLayer,
  PhotoTool,
  ShapeKind,
  ShapeToolSettings,
  TextLayer,
  TextToolSettings,
} from './types';
import { FontPicker } from '../FontPicker';

interface ToolOptionsBarProps {
  activeTool: PhotoTool;
  selectedLayer: PhotoLayer | null;
  brandFonts?: { heading?: string; body?: string };
  cropRect: CropRect | null;
  onCropAspectChange: (aspect: CropAspectPreset) => void;
  onCropStraightenChange: (deg: number) => void;
  onApplyCrop: () => void;
  onCancelCrop: () => void;
  brushSettings: BrushSettings;
  onBrushChange: (patch: Partial<BrushSettings>) => void;
  shapeSettings: ShapeToolSettings;
  onShapeSettingsChange: (patch: Partial<ShapeToolSettings>) => void;
  textSettings: TextToolSettings;
  onTextSettingsChange: (patch: Partial<TextToolSettings>) => void;
  onUpdateSelectedLayer: (patch: Partial<PhotoLayer>, recordHistory?: boolean) => void;
  onRotateLayer90: (dir: 1 | -1) => void;
  onFlipLayer: (axis: 'x' | 'y') => void;
}

const CROP_PRESETS: { id: CropAspectPreset; label: string }[] = [
  { id: 'free', label: 'Free' },
  { id: '1:1', label: '1:1' },
  { id: '4:5', label: '4:5' },
  { id: '16:9', label: '16:9' },
  { id: '9:16', label: '9:16' },
  { id: '4:3', label: '4:3' },
  { id: '3:2', label: '3:2' },
];

const SHAPE_KINDS: { id: ShapeKind; label: string }[] = [
  { id: 'rect', label: 'Rect' },
  { id: 'rounded-rect', label: 'Rounded' },
  { id: 'ellipse', label: 'Ellipse' },
  { id: 'triangle', label: 'Triangle' },
  { id: 'star', label: 'Star' },
  { id: 'line', label: 'Line' },
];

export function ToolOptionsBar({
  activeTool,
  selectedLayer,
  brandFonts,
  cropRect,
  onCropAspectChange,
  onCropStraightenChange,
  onApplyCrop,
  onCancelCrop,
  brushSettings,
  onBrushChange,
  shapeSettings,
  onShapeSettingsChange,
  textSettings,
  onTextSettingsChange,
  onUpdateSelectedLayer,
  onRotateLayer90,
  onFlipLayer,
}: ToolOptionsBarProps) {
  if (activeTool === 'crop' && cropRect) {
    return (
      <div className="photo-options-bar" aria-label="Crop tool options">
        <span className="photo-opt-label">Aspect</span>
        <div className="photo-opt-pills">
          {CROP_PRESETS.map((p) => (
            <button
              key={p.id}
              id={`photo-crop-aspect-${p.id.replace(':', '-')}`}
              type="button"
              className={`photo-opt-pill ${cropRect.aspect === p.id ? 'active' : ''}`}
              onClick={() => onCropAspectChange(p.id)}
            >
              {p.label}
            </button>
          ))}
        </div>

        <div className="photo-opt-sep" />

        <label className="photo-opt-slider">
          <span>Straighten</span>
          <input
            id="photo-crop-straighten"
            type="range"
            min={-45}
            max={45}
            step={0.5}
            value={cropRect.straighten}
            onChange={(e) => onCropStraightenChange(Number(e.target.value))}
          />
          <span className="mono photo-opt-val">
            {cropRect.straighten > 0 ? `+${cropRect.straighten}°` : `${cropRect.straighten}°`}
          </span>
        </label>

        <div className="photo-opt-spacer" />

        <button
          id="photo-crop-cancel-btn"
          type="button"
          className="photo-opt-btn"
          onClick={onCancelCrop}
        >
          <X size={13} /> Cancel
        </button>
        <button
          id="photo-crop-apply-btn"
          type="button"
          className="photo-opt-btn primary"
          onClick={onApplyCrop}
        >
          <Check size={13} /> Apply Crop
        </button>
      </div>
    );
  }

  if (activeTool === 'brush' || activeTool === 'eraser') {
    const isEraser = activeTool === 'eraser';
    return (
      <div className="photo-options-bar" aria-label={`${isEraser ? 'Eraser' : 'Brush'} options`}>
        <span className="photo-opt-label">{isEraser ? 'Eraser' : 'Brush'}</span>

        <label className="photo-opt-slider">
          <span>Size</span>
          <input
            type="range"
            min={2}
            max={180}
            value={brushSettings.size}
            onChange={(e) => onBrushChange({ size: Number(e.target.value) })}
          />
          <span className="mono photo-opt-val">{brushSettings.size}px</span>
        </label>

        <label className="photo-opt-slider">
          <span>Hardness</span>
          <input
            type="range"
            min={0}
            max={100}
            value={brushSettings.hardness}
            onChange={(e) => onBrushChange({ hardness: Number(e.target.value) })}
          />
          <span className="mono photo-opt-val">{brushSettings.hardness}%</span>
        </label>

        <label className="photo-opt-slider">
          <span>Opacity</span>
          <input
            type="range"
            min={5}
            max={100}
            value={brushSettings.opacity}
            onChange={(e) => onBrushChange({ opacity: Number(e.target.value) })}
          />
          <span className="mono photo-opt-val">{brushSettings.opacity}%</span>
        </label>

        {!isEraser && (
          <label className="photo-opt-color">
            <span>Color</span>
            <input
              type="color"
              value={brushSettings.color}
              onChange={(e) => onBrushChange({ color: e.target.value })}
            />
          </label>
        )}
      </div>
    );
  }

  if (activeTool === 'shape' || (activeTool === 'select' && selectedLayer?.kind === 'shape')) {
    const isEditingLayer = selectedLayer?.kind === 'shape';
    const currentKind = isEditingLayer ? selectedLayer.shapeKind : shapeSettings.shapeKind;
    const fillColor = isEditingLayer ? selectedLayer.fillColor : shapeSettings.fillColor;
    const fillEnabled = isEditingLayer ? selectedLayer.fillEnabled : shapeSettings.fillEnabled;
    const strokeColor = isEditingLayer ? selectedLayer.strokeColor : shapeSettings.strokeColor;
    const strokeWidth = isEditingLayer ? selectedLayer.strokeWidth : shapeSettings.strokeWidth;

    return (
      <div className="photo-options-bar" aria-label="Shape options">
        <span className="photo-opt-label">Shape</span>
        <div className="photo-opt-pills">
          {SHAPE_KINDS.map((s) => (
            <button
              key={s.id}
              type="button"
              className={`photo-opt-pill ${currentKind === s.id ? 'active' : ''}`}
              onClick={() => {
                onShapeSettingsChange({ shapeKind: s.id });
                if (isEditingLayer) onUpdateSelectedLayer({ shapeKind: s.id });
              }}
            >
              {s.label}
            </button>
          ))}
        </div>

        <div className="photo-opt-sep" />

        <label className="photo-opt-check">
          <input
            type="checkbox"
            checked={fillEnabled}
            onChange={(e) => {
              onShapeSettingsChange({ fillEnabled: e.target.checked });
              if (isEditingLayer) onUpdateSelectedLayer({ fillEnabled: e.target.checked });
            }}
          />
          <span>Fill</span>
        </label>
        <input
          type="color"
          className="photo-opt-color-input"
          value={fillColor}
          onChange={(e) => {
            onShapeSettingsChange({ fillColor: e.target.value });
            if (isEditingLayer) onUpdateSelectedLayer({ fillColor: e.target.value }, false);
          }}
          aria-label="Shape fill color"
        />

        <label className="photo-opt-color">
          <span>Stroke</span>
          <input
            type="color"
            value={strokeColor}
            onChange={(e) => {
              onShapeSettingsChange({ strokeColor: e.target.value });
              if (isEditingLayer) onUpdateSelectedLayer({ strokeColor: e.target.value }, false);
            }}
          />
        </label>

        <label className="photo-opt-slider compact">
          <input
            type="range"
            min={0}
            max={24}
            value={strokeWidth}
            onChange={(e) => {
              const v = Number(e.target.value);
              onShapeSettingsChange({ strokeWidth: v });
              if (isEditingLayer) onUpdateSelectedLayer({ strokeWidth: v }, false);
            }}
          />
          <span className="mono photo-opt-val">{strokeWidth}px</span>
        </label>
      </div>
    );
  }

  if (activeTool === 'text' || (activeTool === 'select' && selectedLayer?.kind === 'text')) {
    const textLayer = selectedLayer?.kind === 'text' ? (selectedLayer as TextLayer) : null;
    const fontFamily = textLayer ? textLayer.fontFamily : textSettings.fontFamily;
    const fontSize = textLayer ? textLayer.fontSize : textSettings.fontSize;
    const color = textLayer ? textLayer.color : textSettings.color;
    const align = textLayer ? textLayer.align : textSettings.align;
    const fontWeight = textLayer ? textLayer.fontWeight : textSettings.fontWeight;

    return (
      <div className="photo-options-bar" aria-label="Text tool options">
        <span className="photo-opt-label">Text</span>

        {textLayer ? (
          <input
            id="photo-text-content-input"
            type="text"
            className="photo-opt-text-input"
            value={textLayer.text.replace(/\n/g, ' \\n ')}
            onChange={(e) =>
              onUpdateSelectedLayer({ text: e.target.value.replace(/\s*\\n\s*/g, '\n') }, false)
            }
            placeholder="Edit layer text…"
            aria-label="Selected text layer content"
          />
        ) : (
          <span className="photo-opt-hint">Click canvas to place text layer</span>
        )}

        <FontPicker
          id="photo-text-font-picker"
          compact
          value={fontFamily}
          brandFonts={brandFonts}
          ariaLabel="Photo text font family"
          onChange={(cssFamily) => {
            onTextSettingsChange({ fontFamily: cssFamily });
            if (textLayer) onUpdateSelectedLayer({ fontFamily: cssFamily });
          }}
        />

        <label className="photo-opt-slider compact">
          <span>Size</span>
          <input
            type="range"
            min={12}
            max={160}
            value={fontSize}
            onChange={(e) => {
              const v = Number(e.target.value);
              onTextSettingsChange({ fontSize: v });
              if (textLayer) onUpdateSelectedLayer({ fontSize: v }, false);
            }}
          />
          <span className="mono photo-opt-val">{fontSize}px</span>
        </label>

        <select
          className="photo-opt-select"
          value={fontWeight}
          onChange={(e) => {
            const v = Number(e.target.value);
            onTextSettingsChange({ fontWeight: v });
            if (textLayer) onUpdateSelectedLayer({ fontWeight: v });
          }}
          aria-label="Font weight"
        >
          <option value={400}>Regular</option>
          <option value={600}>Semibold</option>
          <option value={700}>Bold</option>
          <option value={800}>Heavy</option>
        </select>

        <input
          type="color"
          className="photo-opt-color-input"
          value={color}
          onChange={(e) => {
            onTextSettingsChange({ color: e.target.value });
            if (textLayer) onUpdateSelectedLayer({ color: e.target.value }, false);
          }}
          aria-label="Text color"
        />

        <div className="photo-opt-pills">
          {(
            [
              ['left', AlignLeft],
              ['center', AlignCenter],
              ['right', AlignRight],
            ] as const
          ).map(([mode, Icon]) => (
            <button
              key={mode}
              type="button"
              className={`photo-opt-pill ${align === mode ? 'active' : ''}`}
              onClick={() => {
                onTextSettingsChange({ align: mode });
                if (textLayer) onUpdateSelectedLayer({ align: mode });
              }}
              title={`Align ${mode}`}
            >
              <Icon size={12} />
            </button>
          ))}
        </div>
      </div>
    );
  }

  return (
    <div className="photo-options-bar" aria-label="Transform and tool options">
      <span className="photo-opt-label">
        {activeTool === 'select'
          ? 'Transform'
          : activeTool === 'eyedropper'
            ? 'Eyedropper'
            : activeTool === 'hand'
              ? 'Hand / Pan'
              : 'Zoom'}
      </span>

      {selectedLayer && !selectedLayer.locked ? (
        <>
          <span className="photo-opt-hint mono">
            {selectedLayer.name} · {Math.round(selectedLayer.width)}×{Math.round(selectedLayer.height)}px ·{' '}
            {Math.round(selectedLayer.rotation)}°
          </span>
          <div className="photo-opt-sep" />
          <button
            type="button"
            className="photo-opt-btn"
            onClick={() => onRotateLayer90(-1)}
            title="Rotate layer 90° CCW"
          >
            <RotateCcw size={12} /> -90°
          </button>
          <button
            type="button"
            className="photo-opt-btn"
            onClick={() => onRotateLayer90(1)}
            title="Rotate layer 90° CW"
          >
            <RotateCw size={12} /> +90°
          </button>
          <button
            type="button"
            className={`photo-opt-btn ${selectedLayer.flipX ? 'active' : ''}`}
            onClick={() => onFlipLayer('x')}
            title="Flip layer horizontally"
          >
            <FlipHorizontal2 size={12} /> Flip H
          </button>
          <button
            type="button"
            className={`photo-opt-btn ${selectedLayer.flipY ? 'active' : ''}`}
            onClick={() => onFlipLayer('y')}
            title="Flip layer vertically"
          >
            <FlipVertical2 size={12} /> Flip V
          </button>
        </>
      ) : (
        <span className="photo-opt-hint">
          {activeTool === 'eyedropper'
            ? 'Click or drag anywhere on the canvas to sample a color.'
            : activeTool === 'hand'
              ? 'Drag to pan canvas · Hold Space anytime to pan.'
              : activeTool === 'zoom'
                ? 'Click to zoom in · Alt+Click to zoom out · Scroll to zoom.'
                : 'Select an unlocked layer to move, resize, rotate, or flip.'}
        </span>
      )}
    </div>
  );
}
