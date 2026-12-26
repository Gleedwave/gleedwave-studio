import { useRef, type ChangeEvent } from 'react';
import {
  Check,
  Image as ImageIcon,
  RotateCcw,
  SplitSquareHorizontal,
  Trash2,
  Upload,
  X,
} from 'lucide-react';
import type { SharedColorPreset } from '../../lib/colorPresets';
import {
  DEFAULT_ADJUSTMENTS,
  isNeutralAdjustments,
  type ColorAdjustments,
  type ImageLayer,
} from './types';
import { getColorGradingProcessor } from './renderPipeline';

interface AdjustmentsPanelProps {
  targetLayer: ImageLayer | null;
  presets: SharedColorPreset[];
  showBefore: boolean;
  onToggleBeforeAfter: () => void;
  onBeginEdit: () => void;
  onChangeAdjustment: (key: keyof ColorAdjustments, value: number) => void;
  onApplyPreset: (preset: SharedColorPreset) => void;
  onChangeLutIntensity: (intensity: number) => void;
  onClearActiveLut: () => void;
  onImportCubeFile: (file: File) => void;
  onDeleteCustomPreset: (id: string) => void;
  onResetAdjustments: () => void;
}

interface SliderSpec {
  key: keyof ColorAdjustments;
  label: string;
  min: number;
  max: number;
  step?: number;
}

const LIGHT_SLIDERS: SliderSpec[] = [
  { key: 'exposure', label: 'Exposure', min: -100, max: 100 },
  { key: 'contrast', label: 'Contrast', min: -100, max: 100 },
  { key: 'highlights', label: 'Highlights', min: -100, max: 100 },
  { key: 'shadows', label: 'Shadows', min: -100, max: 100 },
];

const COLOR_SLIDERS: SliderSpec[] = [
  { key: 'temperature', label: 'Temperature', min: -100, max: 100 },
  { key: 'tint', label: 'Tint', min: -100, max: 100 },
  { key: 'vibrance', label: 'Vibrance', min: -100, max: 100 },
  { key: 'saturation', label: 'Saturation', min: -100, max: 100 },
];

export function AdjustmentsPanel({
  targetLayer,
  presets,
  showBefore,
  onToggleBeforeAfter,
  onBeginEdit,
  onChangeAdjustment,
  onApplyPreset,
  onChangeLutIntensity,
  onClearActiveLut,
  onImportCubeFile,
  onDeleteCustomPreset,
  onResetAdjustments,
}: AdjustmentsPanelProps) {
  const cubeInputRef = useRef<HTMLInputElement | null>(null);
  const processor = getColorGradingProcessor();

  const handleCubeInputChange = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) onImportCubeFile(file);
  };

  if (!targetLayer) {
    return (
      <div className="photo-empty-state">
        <ImageIcon size={20} />
        <strong>No Image Layer</strong>
        <span>Import a photo or apply an image template to adjust color &amp; LUTs.</span>
      </div>
    );
  }

  const adj: ColorAdjustments = {
    ...DEFAULT_ADJUSTMENTS,
    ...(targetLayer.adjustments ?? {}),
  };
  const activeLut = targetLayer.activeLut ?? null;
  const hasChanges = !isNeutralAdjustments(adj) || Boolean(activeLut);

  const renderSliderGroup = (title: string, defs: SliderSpec[]) => (
    <div className="photo-drawer-section">
      <div className="photo-section-label">{title}</div>
      <div className="photo-slider-list">
        {defs.map((spec) => {
          const val = adj[spec.key];
          const isModified = val !== DEFAULT_ADJUSTMENTS[spec.key];
          return (
            <div key={spec.key} className="photo-slider-row">
              <div className="photo-slider-head">
                <span>{spec.label}</span>
                <button
                  type="button"
                  className={`photo-slider-val mono ${isModified ? 'modified' : ''}`}
                  title="Click to reset slider to 0"
                  onClick={() => {
                    onBeginEdit();
                    onChangeAdjustment(spec.key, 0);
                  }}
                >
                  {val > 0 ? `+${val}` : val}
                </button>
              </div>
              <input
                id={`photo-adj-${spec.key}`}
                type="range"
                min={spec.min}
                max={spec.max}
                step={spec.step ?? 1}
                value={val}
                disabled={showBefore}
                onPointerDown={onBeginEdit}
                onChange={(e) => onChangeAdjustment(spec.key, Number(e.target.value))}
                className="photo-range"
              />
            </div>
          );
        })}
      </div>
    </div>
  );

  return (
    <>
      <input
        ref={cubeInputRef}
        id="photo-cube-lut-input"
        type="file"
        accept=".cube,text/plain"
        onChange={handleCubeInputChange}
        style={{ display: 'none' }}
      />

      {/* Target Layer + Engine Badge + Before/After & Reset Controls */}
      <div className="photo-drawer-section">
        <div className="photo-section-head-row">
          <span className="photo-adj-target" title={`Grading layer: ${targetLayer.name}`}>
            <ImageIcon size={12} />
            <span>{targetLayer.name}</span>
          </span>
          <span
            id="photo-adj-engine-badge"
            className="photo-pipeline-badge mono"
            title={`Active client-side shader renderer: ${processor.id}`}
          >
            {processor.backend.toUpperCase()}
          </span>
        </div>

        <div className="photo-adj-action-row">
          <button
            id="photo-before-after-btn"
            type="button"
            className={`photo-adj-toggle-btn ${showBefore ? 'active' : ''}`}
            onClick={onToggleBeforeAfter}
            aria-pressed={showBefore}
            title="Toggle between original ungraded photo (Before) and live adjustments (After)"
          >
            <SplitSquareHorizontal size={13} />
            <span>{showBefore ? 'Before (Original)' : 'Before / After'}</span>
          </button>

          <button
            id="photo-reset-adjustments-btn"
            type="button"
            className="photo-adj-reset-btn"
            disabled={!hasChanges}
            onClick={onResetAdjustments}
            title="Reset all adjustments and active LUT on this layer"
          >
            <RotateCcw size={12} />
            <span>Reset</span>
          </button>
        </div>

        {showBefore && (
          <div className="photo-before-banner">
            Previewing original unmodified image layer. Toggle off to resume editing.
          </div>
        )}
      </div>

      {/* Presets & Client-Side .cube LUT Import */}
      <div className="photo-drawer-section">
        <div className="photo-section-head-row">
          <span className="photo-section-label">Presets &amp; 3D LUTs</span>
          <button
            id="photo-import-cube-btn"
            type="button"
            className="photo-cube-import-btn"
            onClick={() => cubeInputRef.current?.click()}
            title="Load a local .cube 3D LUT file (100% client-side)"
          >
            <Upload size={11} /> Load .cube
          </button>
        </div>

        {activeLut && (
          <div className="photo-active-lut-card">
            <div className="photo-section-head-row">
              <span className="photo-active-lut-name">
                <strong>{activeLut.name}</strong>
                {activeLut.cubeLut && (
                  <em className="mono">{activeLut.cubeLut.size}³ LUT</em>
                )}
              </span>
              <button
                type="button"
                className="photo-row-btn"
                onClick={onClearActiveLut}
                title="Clear active LUT"
                aria-label="Clear active LUT"
              >
                <X size={12} />
              </button>
            </div>
            <div className="photo-slider-row">
              <div className="photo-slider-head">
                <span>Intensity</span>
                <span className="photo-slider-val mono">{activeLut.intensity}%</span>
              </div>
              <input
                id="photo-lut-intensity"
                type="range"
                min={0}
                max={100}
                value={activeLut.intensity}
                disabled={showBefore}
                onPointerDown={onBeginEdit}
                onChange={(e) => onChangeLutIntensity(Number(e.target.value))}
                className="photo-range"
              />
            </div>
          </div>
        )}

        <div className="photo-preset-strip">
          {presets.map((preset) => {
            const isActive = activeLut?.id === preset.id;
            const isCustom = !preset.isBuiltIn;
            return (
              <div
                key={preset.id}
                className={`photo-look-chip-wrap ${isActive ? 'active' : ''}`}
              >
                <button
                  id={`photo-preset-${preset.id}`}
                  type="button"
                  className={`photo-look-chip ${isActive ? 'active' : ''}`}
                  onClick={() => onApplyPreset(preset)}
                  title={preset.description || preset.name}
                >
                  <span
                    className="photo-look-swatch"
                    style={{
                      background: `linear-gradient(135deg, ${preset.swatch[0]}, ${preset.swatch[1]}, ${preset.swatch[2]})`,
                    }}
                  />
                  <span className="photo-look-name">{preset.name}</span>
                  {preset.cubeLut && <em className="photo-lut-pill mono">LUT</em>}
                  {isActive && <Check size={11} className="photo-look-check" />}
                </button>
                {isCustom && (
                  <button
                    type="button"
                    className="photo-look-del"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteCustomPreset(preset.id);
                    }}
                    title={`Delete "${preset.name}"`}
                    aria-label={`Delete ${preset.name}`}
                  >
                    <Trash2 size={11} />
                  </button>
                )}
              </div>
            );
          })}
        </div>
      </div>

      {/* Core Non-Destructive Lightroom Sliders */}
      {renderSliderGroup('Light', LIGHT_SLIDERS)}
      {renderSliderGroup('Color', COLOR_SLIDERS)}
    </>
  );
}
