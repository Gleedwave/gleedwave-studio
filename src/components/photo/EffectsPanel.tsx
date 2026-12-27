import { useRef, type ChangeEvent } from 'react';
import { Check, Image as ImageIcon, Trash2, Upload, X } from 'lucide-react';
import type { SharedColorPreset } from '../../lib/colorPresets';
import {
  DEFAULT_ADJUSTMENTS,
  type ColorAdjustments,
  type ImageLayer,
} from './types';

interface EffectsPanelProps {
  targetLayer: ImageLayer | null;
  presets: SharedColorPreset[];
  showBefore: boolean;
  onBeginEdit: () => void;
  onChangeAdjustment: <K extends keyof ColorAdjustments>(
    key: K,
    value: ColorAdjustments[K],
  ) => void;
  onApplyPreset: (preset: SharedColorPreset) => void;
  onChangeLutIntensity: (intensity: number) => void;
  onClearActiveLut: () => void;
  onImportCubeFile: (file: File) => void;
  onDeleteCustomPreset: (id: string) => void;
}

interface EffectSliderSpec {
  key: keyof ColorAdjustments;
  label: string;
  min: number;
  max: number;
  step?: number;
}

const CREATIVE_EFFECTS: EffectSliderSpec[] = [
  { key: 'blur', label: 'Gaussian Blur', min: 0, max: 20, step: 0.5 },
  { key: 'motionBlur', label: 'Motion Blur', min: 0, max: 40, step: 1 },
  { key: 'glow', label: 'Glow / Bloom', min: 0, max: 100 },
  { key: 'duotone', label: 'Duotone', min: 0, max: 100 },
  { key: 'sepia', label: 'Sepia', min: 0, max: 100 },
  { key: 'halftone', label: 'Halftone', min: 0, max: 100 },
  { key: 'pixelate', label: 'Pixelate', min: 0, max: 100 },
  { key: 'invert', label: 'Invert', min: 0, max: 100 },
  { key: 'grayscale', label: 'Grayscale', min: 0, max: 100 },
  { key: 'vignette', label: 'Vignette', min: -100, max: 100 },
  { key: 'chromaticAberration', label: 'Chromatic Aberration', min: 0, max: 100 },
];

export function EffectsPanel({
  targetLayer,
  presets,
  showBefore,
  onBeginEdit,
  onChangeAdjustment,
  onApplyPreset,
  onChangeLutIntensity,
  onClearActiveLut,
  onImportCubeFile,
  onDeleteCustomPreset,
}: EffectsPanelProps) {
  const cubeInputRef = useRef<HTMLInputElement | null>(null);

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
        <span>Import a photo to apply 3D LUTs, presets, and creative effects.</span>
      </div>
    );
  }

  const adj: ColorAdjustments = {
    ...DEFAULT_ADJUSTMENTS,
    ...(targetLayer.adjustments ?? {}),
  };
  const activeLut = targetLayer.activeLut ?? null;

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

      {/* Creative Effects */}
      <div className="photo-drawer-section">
        <div className="photo-section-label">Creative Effects</div>
        <div className="photo-slider-list">
          {CREATIVE_EFFECTS.map((spec) => {
            const val = (adj[spec.key] as number | undefined) ?? 0;
            const isModified = val !== 0;
            return (
              <div key={spec.key} className="photo-slider-row">
                <div className="photo-slider-head">
                  <span>{spec.label}</span>
                  <button
                    type="button"
                    className={`photo-slider-val mono ${isModified ? 'modified' : ''}`}
                    title="Click to reset"
                    onClick={() => {
                      onBeginEdit();
                      onChangeAdjustment(spec.key, 0 as never);
                    }}
                  >
                    {val}
                  </button>
                </div>
                <input
                  id={`photo-fx-${spec.key}`}
                  type="range"
                  min={spec.min}
                  max={spec.max}
                  step={spec.step ?? 1}
                  value={val}
                  disabled={showBefore}
                  onPointerDown={onBeginEdit}
                  onChange={(e) => onChangeAdjustment(spec.key, Number(e.target.value) as never)}
                  className="photo-range"
                />
                {spec.key === 'duotone' && val > 0 && (
                  <div className="photo-grid-2" style={{ marginTop: 4 }}>
                    <label className="photo-color-chip">
                      <input
                        type="color"
                        value={adj.duotoneDark ?? '#0f172a'}
                        onChange={(e) => onChangeAdjustment('duotoneDark', e.target.value)}
                      />
                      <span className="mono">Dark</span>
                    </label>
                    <label className="photo-color-chip">
                      <input
                        type="color"
                        value={adj.duotoneLight ?? '#38bdf8'}
                        onChange={(e) => onChangeAdjustment('duotoneLight', e.target.value)}
                      />
                      <span className="mono">Light</span>
                    </label>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}
