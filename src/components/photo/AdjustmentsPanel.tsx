import { useEffect, useState } from 'react';
import { Image as ImageIcon, RotateCcw, SplitSquareHorizontal } from 'lucide-react';
import {
  createDefaultHslMixer,
  DEFAULT_ADJUSTMENTS,
  HSL_CHANNELS,
  isNeutralAdjustments,
  type CanvasTheme,
  type ColorAdjustments,
  type HistogramData,
  type HslChannel,
  type ImageLayer,
  type ToneCurveData,
} from './types';
import { computeHistogramFromSource } from './colorEngine';
import { getColorGradingProcessor, loadHtmlImage } from './renderPipeline';
import { LiveHistogram, ToneCurveEditor } from './ToneCurveEditor';

interface AdjustmentsPanelProps {
  targetLayer: ImageLayer | null;
  theme: CanvasTheme;
  showBefore: boolean;
  onToggleBeforeAfter: () => void;
  onBeginEdit: () => void;
  onChangeAdjustment: <K extends keyof ColorAdjustments>(
    key: K,
    value: ColorAdjustments[K],
  ) => void;
  onResetAdjustments: () => void;
}

interface SliderSpec {
  key: keyof ColorAdjustments;
  label: string;
  min: number;
  max: number;
  step?: number;
  defaultVal?: number;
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

const DETAIL_SLIDERS: SliderSpec[] = [
  { key: 'sharpen', label: 'Sharpen', min: 0, max: 100 },
  { key: 'sharpenRadius', label: 'Sharpen Radius', min: 0.5, max: 5, step: 0.1, defaultVal: 1.5 },
  { key: 'clarity', label: 'Clarity', min: -100, max: 100 },
  { key: 'noiseReduction', label: 'Noise Reduction', min: 0, max: 100 },
  { key: 'dehaze', label: 'Dehaze', min: -100, max: 100 },
];

const OPTICS_SLIDERS: SliderSpec[] = [
  { key: 'vignette', label: 'Vignette', min: -100, max: 100 },
  { key: 'grain', label: 'Film Grain', min: 0, max: 100 },
];

export function AdjustmentsPanel({
  targetLayer,
  theme,
  showBefore,
  onToggleBeforeAfter,
  onBeginEdit,
  onChangeAdjustment,
  onResetAdjustments,
}: AdjustmentsPanelProps) {
  const processor = getColorGradingProcessor();
  const [activeHslChannel, setActiveHslChannel] = useState<HslChannel>('red');
  const [histogram, setHistogram] = useState<HistogramData | null>(null);

  useEffect(() => {
    if (!targetLayer?.src) {
      setHistogram(null);
      return;
    }
    let active = true;
    loadHtmlImage(targetLayer.src)
      .then((img) => {
        if (!active) return;
        setHistogram(computeHistogramFromSource(img));
      })
      .catch(() => {
        if (active) setHistogram(null);
      });
    return () => {
      active = false;
    };
  }, [targetLayer?.src]);

  if (!targetLayer) {
    return (
      <div className="photo-empty-state">
        <ImageIcon size={20} />
        <strong>No Image Layer</strong>
        <span>Import a photo to unlock Light, Color, Tone Curve, Levels, HSL &amp; Detail.</span>
      </div>
    );
  }

  const adj: ColorAdjustments = {
    ...DEFAULT_ADJUSTMENTS,
    ...(targetLayer.adjustments ?? {}),
  };
  const hasChanges = !isNeutralAdjustments(adj) || Boolean(targetLayer.activeLut);
  const hslMap = { ...createDefaultHslMixer(), ...(adj.hsl ?? {}) };
  const activeHsl = hslMap[activeHslChannel];

  const renderSliderGroup = (title: string, defs: SliderSpec[]) => (
    <div className="photo-drawer-section">
      <div className="photo-section-label">{title}</div>
      <div className="photo-slider-list">
        {defs.map((spec) => {
          const fallback = spec.defaultVal ?? 0;
          const val = (adj[spec.key] as number | undefined) ?? fallback;
          const isModified = Math.abs(val - fallback) > 0.001;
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
                    onChangeAdjustment(spec.key, fallback as never);
                  }}
                >
                  {spec.step && spec.step < 1
                    ? val.toFixed(1)
                    : val > 0 && spec.min < 0
                      ? `+${val}`
                      : val}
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
                onChange={(e) => onChangeAdjustment(spec.key, Number(e.target.value) as never)}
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
      {/* Target Layer + Engine Badge + Before/After & Reset All */}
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
          >
            <RotateCcw size={12} />
            <span>Reset All</span>
          </button>
        </div>

        {showBefore && (
          <div className="photo-before-banner">
            Previewing original ungraded image. Toggle off to resume editing.
          </div>
        )}
      </div>

      {/* Light & Color */}
      {renderSliderGroup('Light', LIGHT_SLIDERS)}
      {renderSliderGroup('Color', COLOR_SLIDERS)}

      {/* Tone Curve */}
      <div className="photo-drawer-section">
        <div className="photo-section-label">Tone Curve</div>
        <ToneCurveEditor
          curve={adj.toneCurve}
          onBeginEdit={onBeginEdit}
          onChange={(nextCurve: ToneCurveData) => onChangeAdjustment('toneCurve', nextCurve)}
        />
      </div>

      {/* Levels + Live Histogram */}
      <div className="photo-drawer-section">
        <div className="photo-section-label">Levels &amp; Histogram</div>
        <LiveHistogram histogram={histogram} theme={theme} />
        <div className="photo-slider-list" style={{ marginTop: 8 }}>
          <div className="photo-slider-row">
            <div className="photo-slider-head">
              <span>Black Point</span>
              <span className="photo-slider-val mono">{adj.levelsBlack ?? 0}</span>
            </div>
            <input
              id="photo-adj-levelsBlack"
              type="range"
              min={0}
              max={200}
              step={1}
              value={adj.levelsBlack ?? 0}
              disabled={showBefore}
              onPointerDown={onBeginEdit}
              onChange={(e) => onChangeAdjustment('levelsBlack', Number(e.target.value))}
              className="photo-range"
            />
          </div>
          <div className="photo-slider-row">
            <div className="photo-slider-head">
              <span>Midtones (Gamma)</span>
              <span className="photo-slider-val mono">{(adj.levelsMid ?? 1).toFixed(2)}</span>
            </div>
            <input
              id="photo-adj-levelsMid"
              type="range"
              min={0.25}
              max={2.5}
              step={0.05}
              value={adj.levelsMid ?? 1}
              disabled={showBefore}
              onPointerDown={onBeginEdit}
              onChange={(e) => onChangeAdjustment('levelsMid', Number(e.target.value))}
              className="photo-range"
            />
          </div>
          <div className="photo-slider-row">
            <div className="photo-slider-head">
              <span>White Point</span>
              <span className="photo-slider-val mono">{adj.levelsWhite ?? 255}</span>
            </div>
            <input
              id="photo-adj-levelsWhite"
              type="range"
              min={55}
              max={255}
              step={1}
              value={adj.levelsWhite ?? 255}
              disabled={showBefore}
              onPointerDown={onBeginEdit}
              onChange={(e) => onChangeAdjustment('levelsWhite', Number(e.target.value))}
              className="photo-range"
            />
          </div>
        </div>
      </div>

      {/* HSL Color Mixer (8 channels) */}
      <div className="photo-drawer-section">
        <div className="photo-section-label">HSL Color Mixer</div>
        <div className="photo-hsl-channels">
          {HSL_CHANNELS.map((ch) => (
            <button
              key={ch.id}
              type="button"
              className={`photo-hsl-dot ${activeHslChannel === ch.id ? 'active' : ''}`}
              style={{ backgroundColor: ch.swatch }}
              title={ch.label}
              aria-label={`HSL ${ch.label}`}
              onClick={() => setActiveHslChannel(ch.id)}
            />
          ))}
        </div>
        <div className="photo-slider-list" style={{ marginTop: 8 }}>
          {(
            [
              { k: 'h', label: 'Hue' },
              { k: 's', label: 'Saturation' },
              { k: 'l', label: 'Luminance' },
            ] as const
          ).map(({ k, label }) => (
            <div key={k} className="photo-slider-row">
              <div className="photo-slider-head">
                <span>
                  {HSL_CHANNELS.find((c) => c.id === activeHslChannel)?.label} {label}
                </span>
                <span className="photo-slider-val mono">
                  {activeHsl[k] > 0 ? `+${activeHsl[k]}` : activeHsl[k]}
                </span>
              </div>
              <input
                type="range"
                min={-100}
                max={100}
                value={activeHsl[k]}
                disabled={showBefore}
                onPointerDown={onBeginEdit}
                onChange={(e) => {
                  const nextMap = {
                    ...hslMap,
                    [activeHslChannel]: {
                      ...activeHsl,
                      [k]: Number(e.target.value),
                    },
                  };
                  onChangeAdjustment('hsl', nextMap);
                }}
                className="photo-range"
              />
            </div>
          ))}
        </div>
      </div>

      {/* Detail & Vignette / Film Grain */}
      {renderSliderGroup('Detail', DETAIL_SLIDERS)}
      {renderSliderGroup('Vignette & Film Grain', OPTICS_SLIDERS)}
    </>
  );
}
