import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  RotateCcw,
  Sparkles,
  Sun,
  Palette,
  Wand2,
  Upload,
  BookmarkPlus,
  Trash2,
  Stamp,
} from 'lucide-react';
import {
  DEFAULT_ADJUSTMENTS,
  type BrandWatermarkConfig,
  type CanvasTheme,
  type ColorAdjustments,
  type HistogramData,
  type WatermarkCorner,
} from './types';
import { drawHistogramToCanvas, isNeutralAdjustments } from './colorEngine';
import type { SharedColorPreset } from '../../lib/colorPresets';
import type { BrandKit } from '../../utils/brainStore';

interface AdjustmentsPanelProps {
  adjustments: ColorAdjustments;
  activePresetId: string | null;
  presetIntensity: number;
  presets: SharedColorPreset[];
  activeBrandKit: BrandKit;
  brandWatermark: BrandWatermarkConfig;
  histogram: HistogramData | null;
  theme: CanvasTheme;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onChangeAdjustment: (key: keyof ColorAdjustments, value: number) => void;
  onCommitAdjustmentStart: () => void;
  onApplyPreset: (preset: SharedColorPreset, intensityPct?: number) => void;
  onChangePresetIntensity: (intensityPct: number) => void;
  onImportCubeFile: (file: File) => void;
  onSaveCurrentPreset: (name: string) => void;
  onDeleteCustomPreset: (id: string) => void;
  onChangeBrandWatermark: (patch: Partial<BrandWatermarkConfig>) => void;
  onResetAdjustments: () => void;
}

interface SliderSpec {
  key: keyof ColorAdjustments;
  label: string;
  min: number;
  max: number;
  step?: number;
  unit?: string;
}

const LIGHT_SLIDERS: SliderSpec[] = [
  { key: 'exposure', label: 'Exposure', min: -100, max: 100 },
  { key: 'contrast', label: 'Contrast', min: -100, max: 100 },
  { key: 'highlights', label: 'Highlights', min: -100, max: 100 },
  { key: 'shadows', label: 'Shadows', min: -100, max: 100 },
  { key: 'whites', label: 'Whites', min: -100, max: 100 },
  { key: 'blacks', label: 'Blacks', min: -100, max: 100 },
];

const COLOR_SLIDERS: SliderSpec[] = [
  { key: 'temperature', label: 'Temperature', min: -100, max: 100 },
  { key: 'tint', label: 'Tint', min: -100, max: 100 },
  { key: 'vibrance', label: 'Vibrance', min: -100, max: 100 },
  { key: 'saturation', label: 'Saturation', min: -100, max: 100 },
];

const EFFECTS_SLIDERS: SliderSpec[] = [
  { key: 'clarity', label: 'Clarity / Sharp', min: -100, max: 100 },
  { key: 'blur', label: 'Blur', min: 0, max: 20, step: 0.5, unit: 'px' },
  { key: 'vignette', label: 'Vignette', min: -100, max: 100 },
  { key: 'grain', label: 'Grain', min: 0, max: 100 },
  { key: 'fade', label: 'Fade', min: 0, max: 100 },
];

export function AdjustmentsPanel({
  adjustments,
  activePresetId,
  presetIntensity,
  presets,
  activeBrandKit,
  brandWatermark,
  histogram,
  theme,
  collapsed,
  onToggleCollapse,
  onChangeAdjustment,
  onCommitAdjustmentStart,
  onApplyPreset,
  onChangePresetIntensity,
  onImportCubeFile,
  onSaveCurrentPreset,
  onDeleteCustomPreset,
  onChangeBrandWatermark,
  onResetAdjustments,
}: AdjustmentsPanelProps) {
  const histCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const cubeInputRef = useRef<HTMLInputElement | null>(null);
  const [savingPreset, setSavingPreset] = useState(false);
  const [customPresetName, setCustomPresetName] = useState('');
  const [openGroups, setOpenGroups] = useState({
    presets: true,
    watermark: true,
    light: true,
    color: true,
    effects: false,
  });

  useEffect(() => {
    const canvas = histCanvasRef.current;
    if (!canvas || collapsed) return;
    drawHistogramToCanvas(canvas, histogram, theme);
  }, [histogram, theme, collapsed]);

  const neutral = isNeutralAdjustments(adjustments) && !activePresetId;

  const handleConfirmSavePreset = () => {
    const name = customPresetName.trim();
    if (!name) return;
    onSaveCurrentPreset(name);
    setCustomPresetName('');
    setSavingPreset(false);
  };

  const renderSliderGroup = (sliders: SliderSpec[]) => (
    <div className="photo-slider-list">
      {sliders.map((spec) => {
        const val = adjustments[spec.key];
        const formatted =
          spec.unit === 'px'
            ? `${val}px`
            : val > 0 && spec.min < 0
              ? `+${val}`
              : String(val);
        return (
          <div key={spec.key} className="photo-adj-row">
            <div className="photo-adj-label-row">
              <span
                className="photo-adj-name"
                onDoubleClick={() => {
                  onCommitAdjustmentStart();
                  onChangeAdjustment(spec.key, DEFAULT_ADJUSTMENTS[spec.key]);
                }}
                title="Double-click to reset"
              >
                {spec.label}
              </span>
              <span className={`photo-adj-val mono ${val !== 0 ? 'modified' : ''}`}>
                {formatted}
              </span>
            </div>
            <input
              id={`photo-adj-${spec.key}`}
              type="range"
              className="photo-range"
              min={spec.min}
              max={spec.max}
              step={spec.step ?? 1}
              value={val}
              onPointerDown={onCommitAdjustmentStart}
              onChange={(e) => onChangeAdjustment(spec.key, Number(e.target.value))}
              aria-label={spec.label}
            />
          </div>
        );
      })}
    </div>
  );

  return (
    <section className="photo-panel-section" aria-label="Develop and Color Grading">
      <div className="photo-panel-header">
        <button
          type="button"
          className="photo-panel-toggle"
          onClick={onToggleCollapse}
          aria-expanded={!collapsed}
        >
          {collapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
          <span>Develop</span>
        </button>
        <button
          id="photo-reset-adjustments-btn"
          type="button"
          className="photo-mini-btn"
          onClick={onResetAdjustments}
          disabled={neutral}
          title="Reset all color adjustments"
        >
          <RotateCcw size={11} /> Reset
        </button>
      </div>

      {!collapsed && (
        <div className="photo-panel-body">
          {/* Live RGB Histogram */}
          <div className="photo-histogram-card">
            <div className="photo-histogram-head">
              <span>RGB Histogram</span>
              <div className="photo-hist-dots" aria-hidden="true">
                <i style={{ background: '#ef4444' }} />
                <i style={{ background: '#22c55e' }} />
                <i style={{ background: '#3b82f6' }} />
              </div>
            </div>
            <canvas
              ref={histCanvasRef}
              id="photo-rgb-histogram"
              width={256}
              height={76}
              className="photo-histogram-canvas"
              aria-label="Live RGB luminance histogram"
            />
          </div>

          {/* Shared LUTs & Presets Strip (Synced Live with Cut) */}
          <div className="photo-sub-group">
            <button
              type="button"
              className="photo-sub-toggle"
              onClick={() => setOpenGroups((g) => ({ ...g, presets: !g.presets }))}
            >
              <Sparkles size={12} />
              <span>LUTs &amp; Presets ({presets.length})</span>
              {openGroups.presets ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
            </button>
            {openGroups.presets && (
              <div className="photo-preset-section">
                <div className="photo-preset-actions-row">
                  <input
                    ref={cubeInputRef}
                    id="photo-import-cube-input"
                    type="file"
                    accept=".cube"
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) {
                        onImportCubeFile(f);
                        e.target.value = '';
                      }
                    }}
                  />
                  <button
                    id="photo-import-cube-btn"
                    type="button"
                    className="photo-mini-btn"
                    onClick={() => cubeInputRef.current?.click()}
                    title="Import a 3D .cube LUT (shared with Cut)"
                  >
                    <Upload size={11} /> Import .cube
                  </button>
                  <button
                    id="photo-save-preset-toggle-btn"
                    type="button"
                    className="photo-mini-btn"
                    onClick={() => setSavingPreset((v) => !v)}
                    title="Save current sliders as a shared Photo + Cut preset"
                  >
                    <BookmarkPlus size={11} /> Save Preset
                  </button>
                </div>

                {savingPreset && (
                  <div className="photo-save-preset-bar">
                    <input
                      id="photo-save-preset-name-input"
                      type="text"
                      className="photo-inline-input"
                      placeholder="Preset name…"
                      value={customPresetName}
                      onChange={(e) => setCustomPresetName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter') handleConfirmSavePreset();
                      }}
                    />
                    <button
                      id="photo-save-preset-confirm-btn"
                      type="button"
                      className="photo-mini-btn primary"
                      onClick={handleConfirmSavePreset}
                    >
                      Save
                    </button>
                  </div>
                )}

                <div className="photo-preset-grid">
                  {presets.map((preset) => (
                    <div
                      key={preset.id}
                      className={`photo-preset-chip-wrap ${activePresetId === preset.id ? 'active' : ''}`}
                    >
                      <button
                        id={`photo-preset-${preset.id}`}
                        type="button"
                        className={`photo-preset-chip ${activePresetId === preset.id ? 'active' : ''}`}
                        onClick={() => onApplyPreset(preset)}
                        title={preset.description}
                      >
                        <span
                          className="photo-preset-swatch"
                          style={{
                            background: `linear-gradient(135deg, ${preset.swatch[0]} 0%, ${preset.swatch[1]} 52%, ${preset.swatch[2]} 100%)`,
                          }}
                        />
                        <span className="photo-preset-name">
                          {preset.cubeLut ? `LUT · ${preset.name}` : preset.name}
                        </span>
                      </button>
                      {!preset.isBuiltIn && (
                        <button
                          type="button"
                          className="photo-preset-del"
                          aria-label={`Delete ${preset.name}`}
                          title="Delete custom preset"
                          onClick={() => onDeleteCustomPreset(preset.id)}
                        >
                          <Trash2 size={10} />
                        </button>
                      )}
                    </div>
                  ))}
                </div>

                {/* Preset / LUT Intensity Slider (0-100%) */}
                <div className="photo-adj-row" style={{ marginTop: 6 }}>
                  <div className="photo-adj-label-row">
                    <span className="photo-adj-name">Preset Intensity</span>
                    <span className="photo-adj-val mono modified">{presetIntensity}%</span>
                  </div>
                  <input
                    id="photo-preset-intensity-slider"
                    type="range"
                    className="photo-range"
                    min={0}
                    max={100}
                    step={1}
                    value={presetIntensity}
                    disabled={!activePresetId}
                    onChange={(e) => onChangePresetIntensity(Number(e.target.value))}
                    aria-label="Preset Intensity"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Active Brand Kit Watermark Control */}
          <div className="photo-sub-group">
            <button
              type="button"
              className="photo-sub-toggle"
              onClick={() => setOpenGroups((g) => ({ ...g, watermark: !g.watermark }))}
            >
              <Stamp size={12} />
              <span>Brand Watermark</span>
              {openGroups.watermark ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
            </button>
            {openGroups.watermark && (
              <div className="photo-watermark-card">
                <div className="photo-wm-kit-row">
                  <span className="photo-wm-kit-badge">
                    <i style={{ background: activeBrandKit.primaryColor }} />
                    <i style={{ background: activeBrandKit.accentColor }} />
                    <span id="photo-active-brand-name">{activeBrandKit.name}</span>
                  </span>
                  <label className="photo-wm-toggle">
                    <input
                      id="photo-watermark-toggle"
                      type="checkbox"
                      checked={brandWatermark.enabled}
                      onChange={(e) =>
                        onChangeBrandWatermark({ enabled: e.target.checked })
                      }
                    />
                    <span>{brandWatermark.enabled ? 'On' : 'Off'}</span>
                  </label>
                </div>

                <div className="photo-wm-controls">
                  <div className="photo-wm-seg">
                    <button
                      id="photo-wm-mode-logo"
                      type="button"
                      className={`photo-mini-btn ${brandWatermark.mode === 'logo' ? 'primary' : ''}`}
                      onClick={() =>
                        onChangeBrandWatermark({ mode: 'logo', enabled: true })
                      }
                    >
                      Logo
                    </button>
                    <button
                      id="photo-wm-mode-text"
                      type="button"
                      className={`photo-mini-btn ${brandWatermark.mode === 'text' ? 'primary' : ''}`}
                      onClick={() =>
                        onChangeBrandWatermark({ mode: 'text', enabled: true })
                      }
                    >
                      Text
                    </button>
                  </div>

                  <div className="photo-wm-corners" role="group" aria-label="Watermark corner">
                    {(
                      [
                        ['top-left', 'TL'],
                        ['top-right', 'TR'],
                        ['bottom-left', 'BL'],
                        ['bottom-right', 'BR'],
                      ] as [WatermarkCorner, string][]
                    ).map(([corner, label]) => (
                      <button
                        key={corner}
                        id={`photo-wm-corner-${corner}`}
                        type="button"
                        className={`photo-mini-btn ${brandWatermark.corner === corner ? 'primary' : ''}`}
                        onClick={() => onChangeBrandWatermark({ corner })}
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="photo-adj-row">
                  <div className="photo-adj-label-row">
                    <span className="photo-adj-name">Watermark Opacity</span>
                    <span className="photo-adj-val mono">
                      {Math.round(brandWatermark.opacity * 100)}%
                    </span>
                  </div>
                  <input
                    id="photo-wm-opacity-slider"
                    type="range"
                    className="photo-range"
                    min={0.1}
                    max={1}
                    step={0.05}
                    value={brandWatermark.opacity}
                    onChange={(e) =>
                      onChangeBrandWatermark({ opacity: Number(e.target.value) })
                    }
                    aria-label="Watermark Opacity"
                  />
                </div>
              </div>
            )}
          </div>

          {/* Light */}
          <div className="photo-sub-group">
            <button
              type="button"
              className="photo-sub-toggle"
              onClick={() => setOpenGroups((g) => ({ ...g, light: !g.light }))}
            >
              <Sun size={12} />
              <span>Light</span>
              {openGroups.light ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
            </button>
            {openGroups.light && renderSliderGroup(LIGHT_SLIDERS)}
          </div>

          {/* Color */}
          <div className="photo-sub-group">
            <button
              type="button"
              className="photo-sub-toggle"
              onClick={() => setOpenGroups((g) => ({ ...g, color: !g.color }))}
            >
              <Palette size={12} />
              <span>Color</span>
              {openGroups.color ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
            </button>
            {openGroups.color && renderSliderGroup(COLOR_SLIDERS)}
          </div>

          {/* Effects */}
          <div className="photo-sub-group">
            <button
              type="button"
              className="photo-sub-toggle"
              onClick={() => setOpenGroups((g) => ({ ...g, effects: !g.effects }))}
            >
              <Wand2 size={12} />
              <span>Effects</span>
              {openGroups.effects ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
            </button>
            {openGroups.effects && renderSliderGroup(EFFECTS_SLIDERS)}
          </div>
        </div>
      )}
    </section>
  );
}
