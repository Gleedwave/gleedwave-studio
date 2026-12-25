import { useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  RotateCcw,
  Sparkles,
  Sun,
  Palette,
  Wand2,
} from 'lucide-react';
import {
  DEFAULT_ADJUSTMENTS,
  LOOK_PRESETS,
  type CanvasTheme,
  type ColorAdjustments,
  type HistogramData,
  type LookPreset,
} from './types';
import { drawHistogramToCanvas, isNeutralAdjustments } from './colorEngine';

interface AdjustmentsPanelProps {
  adjustments: ColorAdjustments;
  activePresetId: string | null;
  histogram: HistogramData | null;
  theme: CanvasTheme;
  collapsed: boolean;
  onToggleCollapse: () => void;
  onChangeAdjustment: (key: keyof ColorAdjustments, value: number) => void;
  onCommitAdjustmentStart: () => void;
  onApplyPreset: (preset: LookPreset) => void;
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
  histogram,
  theme,
  collapsed,
  onToggleCollapse,
  onChangeAdjustment,
  onCommitAdjustmentStart,
  onApplyPreset,
  onResetAdjustments,
}: AdjustmentsPanelProps) {
  const histCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const [openGroups, setOpenGroups] = useState({
    presets: true,
    light: true,
    color: true,
    effects: true,
  });

  useEffect(() => {
    const canvas = histCanvasRef.current;
    if (!canvas || collapsed) return;
    drawHistogramToCanvas(canvas, histogram, theme);
  }, [histogram, theme, collapsed]);

  const neutral = isNeutralAdjustments(adjustments);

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
    <section className="photo-panel-section" aria-label="Color grading adjustments">
      <div className="photo-panel-header">
        <button
          type="button"
          className="photo-panel-toggle"
          onClick={onToggleCollapse}
          aria-expanded={!collapsed}
        >
          {collapsed ? <ChevronRight size={14} /> : <ChevronDown size={14} />}
          <span>Adjustments</span>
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

          {/* One-click Look Presets */}
          <div className="photo-sub-group">
            <button
              type="button"
              className="photo-sub-toggle"
              onClick={() => setOpenGroups((g) => ({ ...g, presets: !g.presets }))}
            >
              <Sparkles size={12} />
              <span>Look Presets</span>
              {openGroups.presets ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
            </button>
            {openGroups.presets && (
              <div className="photo-preset-grid">
                {LOOK_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    id={`photo-preset-${preset.id}`}
                    type="button"
                    className={`photo-preset-chip ${activePresetId === preset.id ? 'active' : ''}`}
                    onClick={() => onApplyPreset(preset)}
                  >
                    <span
                      className="photo-preset-swatch"
                      style={{
                        background: `linear-gradient(135deg, ${preset.swatch[0]} 0%, ${preset.swatch[1]} 52%, ${preset.swatch[2]} 100%)`,
                      }}
                    />
                    <span className="photo-preset-name">{preset.name}</span>
                  </button>
                ))}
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
