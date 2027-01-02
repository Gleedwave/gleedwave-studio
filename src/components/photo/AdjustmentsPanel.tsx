import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  CircleDot,
  Image as ImageIcon,
  Palette,
  Pipette,
  Spline,
  Upload,
} from 'lucide-react';
import type { SharedColorPreset } from '../../lib/colorPresets';
import {
  BUILTIN_EDIT_PROFILES,
  createDefaultHslMixer,
  DEFAULT_ADJUSTMENTS,
  hasActiveLocalMasks,
  HSL_CHANNELS,
  isNeutralAdjustments,
  WHITE_BALANCE_PRESETS,
  type BuiltinEditProfileId,
  type CanvasTheme,
  type ColorAdjustments,
  type HistogramData,
  type HslChannel,
  type ImageLayer,
  type ToneCurveData,
  type WhiteBalancePreset,
} from './types';
import {
  computeAutoWhiteBalanceFromSource,
  computeHistogramFromSource,
} from './colorEngine';
import { getColorGradingProcessor, loadHtmlImage } from './renderPipeline';
import { LiveHistogram, ToneCurveEditor } from './ToneCurveEditor';
import { ColorGradingWheels } from './ColorGradingWheels';

interface AdjustmentsPanelProps {
  targetLayer: ImageLayer | null;
  theme: CanvasTheme;
  showBefore: boolean;
  wbPickerActive: boolean;
  colorPresets: SharedColorPreset[];
  onToggleBeforeAfter: () => void;
  onToggleWbPicker: () => void;
  onAutoFix: () => void;
  onBeginEdit: () => void;
  onChangeAdjustment: <K extends keyof ColorAdjustments>(
    key: K,
    value: ColorAdjustments[K],
  ) => void;
  onPatchAdjustments: (patch: Partial<ColorAdjustments>) => void;
  onApplyColorPreset: (preset: SharedColorPreset) => void;
  onClearActiveLut: () => void;
  onImportCubeFile: (file: File) => void;
  onResetAdjustments: () => void;
}

interface SliderSpec {
  key: keyof ColorAdjustments;
  label: string;
  min: number;
  max: number;
  step?: number;
  defaultVal?: number;
  gradientClass?: string;
  formatValue?: (val: number) => string;
}

const LIGHT_SLIDERS: SliderSpec[] = [
  { key: 'contrast', label: 'Contrast', min: -100, max: 100 },
  { key: 'highlights', label: 'Highlights', min: -100, max: 100 },
  { key: 'shadows', label: 'Shadows', min: -100, max: 100 },
  { key: 'whites', label: 'Whites', min: -100, max: 100 },
  { key: 'blacks', label: 'Blacks', min: -100, max: 100 },
];

const COLOR_SLIDERS: SliderSpec[] = [
  {
    key: 'temperature',
    label: 'Temp',
    min: -100,
    max: 100,
    gradientClass: 'lr-track-temp',
  },
  {
    key: 'tint',
    label: 'Tint',
    min: -100,
    max: 100,
    gradientClass: 'lr-track-tint',
  },
  {
    key: 'vibrance',
    label: 'Vibrance',
    min: -100,
    max: 100,
    gradientClass: 'lr-track-vibrance',
  },
  {
    key: 'saturation',
    label: 'Saturation',
    min: -100,
    max: 100,
    gradientClass: 'lr-track-saturation',
  },
];

const EFFECTS_SLIDERS: SliderSpec[] = [
  { key: 'texture', label: 'Texture', min: -100, max: 100 },
  { key: 'clarity', label: 'Clarity', min: -100, max: 100 },
  { key: 'dehaze', label: 'Dehaze', min: -100, max: 100 },
  { key: 'vignette', label: 'Vignette', min: -100, max: 100 },
  { key: 'vignetteMidpoint', label: 'Midpoint', min: 0, max: 100, defaultVal: 50 },
  { key: 'vignetteRoundness', label: 'Roundness', min: -100, max: 100, defaultVal: 0 },
  { key: 'vignetteFeather', label: 'Feather', min: 0, max: 100, defaultVal: 50 },
  { key: 'grain', label: 'Grain', min: 0, max: 100 },
  { key: 'grainSize', label: 'Grain Size', min: 0, max: 100, defaultVal: 25 },
  { key: 'grainRoughness', label: 'Roughness', min: 0, max: 100, defaultVal: 50 },
];

const DETAIL_SLIDERS: SliderSpec[] = [
  { key: 'sharpen', label: 'Sharpening', min: 0, max: 100 },
  { key: 'sharpenRadius', label: 'Radius', min: 0.5, max: 5, step: 0.1, defaultVal: 1.5 },
  { key: 'sharpenDetail', label: 'Detail', min: 0, max: 100, defaultVal: 25 },
  { key: 'sharpenMasking', label: 'Masking', min: 0, max: 100, defaultVal: 0 },
  { key: 'noiseReduction', label: 'Noise Reduction', min: 0, max: 100 },
  { key: 'colorNoiseReduction', label: 'Color Noise Reduction', min: 0, max: 100 },
];

const CREATIVE_EFFECTS_SLIDERS: SliderSpec[] = [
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

export function AdjustmentsPanel({
  targetLayer,
  theme,
  showBefore,
  wbPickerActive,
  colorPresets,
  onToggleWbPicker,
  onAutoFix,
  onBeginEdit,
  onChangeAdjustment,
  onPatchAdjustments,
  onApplyColorPreset,
  onClearActiveLut,
  onImportCubeFile,
  onResetAdjustments,
}: AdjustmentsPanelProps) {
  const cubeInputRef = useRef<HTMLInputElement | null>(null);
  const thumbCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const gradedThumbRef = useRef<HTMLCanvasElement | null>(null);

  const [activeHslChannel, setActiveHslChannel] = useState<HslChannel>('red');
  const [histogram, setHistogram] = useState<HistogramData | null>(null);

  // Collapsible accordion states
  const [openLight, setOpenLight] = useState(true);
  const [openCurve, setOpenCurve] = useState(false);
  const [openColor, setOpenColor] = useState(true);
  const [openMixer, setOpenMixer] = useState(false);
  const [openGrading, setOpenGrading] = useState(true);
  const [openEffects, setOpenEffects] = useState(false);
  const [openCreativeEffects, setOpenCreativeEffects] = useState(false);
  const [openDetail, setOpenDetail] = useState(false);

  const adj: ColorAdjustments = useMemo(
    () => ({
      ...DEFAULT_ADJUSTMENTS,
      ...(targetLayer?.adjustments ?? {}),
    }),
    [targetLayer?.adjustments],
  );

  const adjKey = JSON.stringify(adj);
  const lutKey = targetLayer?.activeLut
    ? `${targetLayer.activeLut.id}:${targetLayer.activeLut.intensity}`
    : 'none';
  const masksKey = targetLayer?.localMasks ? JSON.stringify(targetLayer.localMasks) : 'none';

  const loadedSrcRef = useRef<{ src: string; img: HTMLImageElement } | null>(null);

  // Real-time RGB Histogram sampled from the current edited photo (throttled for smooth slider drags)
  useEffect(() => {
    if (!targetLayer?.src) {
      setHistogram(null);
      return;
    }
    let active = true;
    let rafId = 0;

    const computeFromImage = (img: HTMLImageElement) => {
      if (!active) return;
      const sw = Math.min(180, Math.max(32, img.naturalWidth || img.width));
      const sh = Math.min(180, Math.max(32, img.naturalHeight || img.height));
      if (!thumbCanvasRef.current) {
        thumbCanvasRef.current = document.createElement('canvas');
      }
      const thumb = thumbCanvasRef.current;
      if (thumb.width !== sw) thumb.width = sw;
      if (thumb.height !== sh) thumb.height = sh;
      const tctx = thumb.getContext('2d');
      if (!tctx) return;
      tctx.clearRect(0, 0, sw, sh);
      tctx.drawImage(img, 0, 0, sw, sh);

      const hasLut = Boolean(targetLayer.activeLut?.cubeLut && targetLayer.activeLut.intensity > 0);
      const hasMasks = hasActiveLocalMasks(targetLayer.localMasks);
      const needsGrade = !showBefore && (!isNeutralAdjustments(adj) || hasLut || hasMasks);

      if (needsGrade) {
        if (!gradedThumbRef.current) {
          gradedThumbRef.current = document.createElement('canvas');
        }
        const processor = getColorGradingProcessor();
        const graded = processor.process(
          thumb,
          adj,
          gradedThumbRef.current,
          targetLayer.activeLut,
          targetLayer.localMasks,
        );
        setHistogram(computeHistogramFromSource(graded));
      } else {
        setHistogram(computeHistogramFromSource(thumb));
      }
    };

    const run = () => {
      if (!active) return;
      const cached = loadedSrcRef.current;
      if (cached && cached.src === targetLayer.src) {
        rafId = window.requestAnimationFrame(() => computeFromImage(cached.img));
        return;
      }
      loadHtmlImage(targetLayer.src)
        .then((img) => {
          if (!active) return;
          loadedSrcRef.current = { src: targetLayer.src, img };
          rafId = window.requestAnimationFrame(() => computeFromImage(img));
        })
        .catch(() => {
          if (active) setHistogram(null);
        });
    };

    const timer = window.setTimeout(run, 70);
    return () => {
      active = false;
      window.clearTimeout(timer);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [targetLayer?.src, adjKey, lutKey, masksKey, showBefore]);

  if (!targetLayer) {
    return (
      <div className="photo-empty-state">
        <ImageIcon size={20} />
        <strong>No Image Layer</strong>
        <span>Import or open a photo to edit Light, Color, Curve, HSL, Color Grading, Effects &amp; Detail.</span>
      </div>
    );
  }

  const isBw = (adj.grayscale ?? 0) >= 99;
  const hasChanges =
    !isNeutralAdjustments(adj) ||
    Boolean(targetLayer.activeLut) ||
    hasActiveLocalMasks(targetLayer.localMasks);
  const hslMap = { ...createDefaultHslMixer(), ...(adj.hsl ?? {}) };
  const activeHsl = hslMap[activeHslChannel];
  const exposureEv = Number((adj.exposure / 20).toFixed(2));
  const customCubePresets = colorPresets.filter((p) => Boolean(p.cubeLut));
  const activeProfileValue = targetLayer.activeLut?.cubeLut
    ? `lut:${targetLayer.activeLut.id}`
    : adj.profile ?? (isBw ? 'monochrome' : 'color');

  const handleSelectProfile = (val: string) => {
    if (val === '__import_cube__') {
      cubeInputRef.current?.click();
      return;
    }
    if (val.startsWith('lut:')) {
      const lutId = val.slice(4);
      const found = customCubePresets.find((p) => p.id === lutId);
      if (found) onApplyColorPreset(found);
      return;
    }
    const profile = BUILTIN_EDIT_PROFILES.find((p) => p.id === (val as BuiltinEditProfileId));
    if (!profile) return;
    onBeginEdit();
    if (targetLayer.activeLut) onClearActiveLut();
    onPatchAdjustments({
      profile: profile.id,
      ...profile.adjustments,
    });
  };

  const handleSelectWhiteBalance = async (presetId: WhiteBalancePreset) => {
    onBeginEdit();
    if (presetId === 'auto' && targetLayer.src) {
      try {
        const img = await loadHtmlImage(targetLayer.src);
        const wb = computeAutoWhiteBalanceFromSource(img);
        onPatchAdjustments({
          whiteBalance: 'auto',
          temperature: wb.temperature,
          tint: wb.tint,
        });
        return;
      } catch {
        // fallback below
      }
    }
    const preset = WHITE_BALANCE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    if (presetId === 'custom') {
      onChangeAdjustment('whiteBalance', 'custom');
    } else {
      onPatchAdjustments({
        whiteBalance: preset.id,
        temperature: preset.temp,
        tint: preset.tint,
      });
    }
  };

  const renderSlider = (spec: SliderSpec) => {
    const fallback = spec.defaultVal ?? 0;
    const val = (adj[spec.key] as number | undefined) ?? fallback;
    const isModified = Math.abs(val - fallback) > 0.001;
    const displayVal = spec.formatValue
      ? spec.formatValue(val)
      : spec.step && spec.step < 1
        ? val.toFixed(1)
        : val > 0 && spec.min < 0
          ? `+${val}`
          : String(val);

    return (
      <div key={spec.key} className="photo-slider-row lr-slider-row">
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
            {displayVal}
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
          onChange={(e) => {
            const num = Number(e.target.value);
            if (spec.key === 'temperature' || spec.key === 'tint') {
              onPatchAdjustments({ [spec.key]: num, whiteBalance: 'custom' });
            } else {
              onChangeAdjustment(spec.key, num as never);
            }
          }}
          className={`photo-range lr-slider ${spec.gradientClass ?? ''}`}
        />
      </div>
    );
  };

  const mp = ((targetLayer.naturalWidth * targetLayer.naturalHeight) / 1_000_000).toFixed(1);

  return (
    <div className="lr-edit-panel" data-testid="photo-edit-panel">
      <input
        ref={cubeInputRef}
        type="file"
        accept=".cube"
        style={{ display: 'none' }}
        onChange={(e) => {
          const f = e.target.files?.[0];
          e.target.value = '';
          if (f) onImportCubeFile(f);
        }}
      />

      {/* 1. Live RGB Histogram + EXIF / Info Line */}
      <div className="lr-histogram-block" data-testid="photo-live-histogram">
        <LiveHistogram histogram={histogram} theme={theme} />
        <div className="lr-exif-row mono" title={`${targetLayer.name} (${targetLayer.naturalWidth}×${targetLayer.naturalHeight})`}>
          <span>ISO 100</span>
          <span>35mm</span>
          <span>f/2.8</span>
          <span>1/250</span>
          <span className="lr-exif-dim">
            {targetLayer.naturalWidth}×{targetLayer.naturalHeight} ({mp}MP)
          </span>
        </div>
      </div>

      {/* 2. Edit Header Row: Edit + Auto / B&W / Reset pills */}
      <div className="lr-edit-header">
        <span className="lr-edit-heading">Edit</span>
        <div className="lr-pill-row">
          <button
            id="photo-edit-auto-btn"
            type="button"
            className="lr-pill-btn"
            disabled={showBefore}
            onClick={onAutoFix}
            title="Auto-balance Exposure, Contrast, Highlights, Shadows & Vibrance"
          >
            Auto
          </button>
          <button
            id="photo-edit-bw-btn"
            type="button"
            className={`lr-pill-btn ${isBw ? 'active' : ''}`}
            aria-pressed={isBw}
            disabled={showBefore}
            onClick={() => {
              onBeginEdit();
              onPatchAdjustments(
                isBw
                  ? { grayscale: 0, profile: 'color' }
                  : { grayscale: 100, profile: 'monochrome' },
              );
            }}
            title="Toggle Monochrome / Black & White"
          >
            B&amp;W
          </button>
          <button
            id="photo-reset-adjustments-btn"
            type="button"
            className="lr-pill-btn lr-pill-reset"
            disabled={!hasChanges}
            onClick={onResetAdjustments}
            title="Reset all adjustments & masks"
          >
            Reset
          </button>
        </div>
      </div>

      {/* 3. Profile Selector Row */}
      <div className="lr-profile-row">
        <label htmlFor="photo-profile-select" className="lr-profile-label">
          Profile
        </label>
        <select
          id="photo-profile-select"
          className="lr-inline-select"
          value={activeProfileValue}
          disabled={showBefore}
          onChange={(e) => handleSelectProfile(e.target.value)}
        >
          {BUILTIN_EDIT_PROFILES.map((p) => (
            <option key={p.id} value={p.id}>
              {p.label}
            </option>
          ))}
          {customCubePresets.length > 0 && (
            <optgroup label="Custom .cube LUTs">
              {customCubePresets.map((p) => (
                <option key={p.id} value={`lut:${p.id}`}>
                  {p.name}
                </option>
              ))}
            </optgroup>
          )}
          <option value="__import_cube__">+ Import .cube LUT…</option>
        </select>
        <button
          type="button"
          className="photo-icon-mini"
          title="Import custom .cube 3D LUT"
          onClick={() => cubeInputRef.current?.click()}
        >
          <Upload size={11} />
        </button>
      </div>

      {showBefore && (
        <div className="photo-before-banner">
          Previewing original ungraded image. Toggle Before/After off to resume editing.
        </div>
      )}

      {/* 4. Accordion: LIGHT */}
      <div className="lr-accordion" data-testid="photo-accordion-light">
        <button
          id="photo-accordion-light-btn"
          type="button"
          className="lr-accordion-trigger"
          aria-expanded={openLight}
          onClick={() => setOpenLight((v) => !v)}
        >
          {openLight ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          <span>Light</span>
        </button>

        {openLight && (
          <div className="lr-accordion-body">
            <div className="photo-slider-list">
              {/* Exposure in -5.00 to +5.00 EV */}
              <div className="photo-slider-row lr-slider-row">
                <div className="photo-slider-head">
                  <span>Exposure</span>
                  <button
                    type="button"
                    className={`photo-slider-val mono ${Math.abs(exposureEv) > 0.005 ? 'modified' : ''}`}
                    title="Click to reset Exposure"
                    onClick={() => {
                      onBeginEdit();
                      onChangeAdjustment('exposure', 0);
                    }}
                  >
                    {exposureEv > 0 ? `+${exposureEv.toFixed(2)}` : exposureEv.toFixed(2)}
                  </button>
                </div>
                <input
                  id="photo-adj-exposure"
                  type="range"
                  min={-5}
                  max={5}
                  step={0.05}
                  value={exposureEv}
                  disabled={showBefore}
                  onPointerDown={onBeginEdit}
                  onChange={(e) =>
                    onChangeAdjustment('exposure', Math.round(Number(e.target.value) * 20))
                  }
                  className="photo-range lr-slider"
                />
              </div>

              {LIGHT_SLIDERS.map(renderSlider)}
            </div>

            {/* Expandable Curve sub-panel */}
            <button
              id="photo-subpanel-curve-btn"
              type="button"
              className={`lr-subpanel-row ${openCurve ? 'open' : ''}`}
              aria-expanded={openCurve}
              onClick={() => setOpenCurve((v) => !v)}
            >
              <span className="lr-subpanel-left">
                <Spline size={13} />
                <span>Curve</span>
              </span>
              {openCurve ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
            </button>
            {openCurve && (
              <div className="lr-subpanel-content">
                <ToneCurveEditor
                  curve={adj.toneCurve}
                  onBeginEdit={onBeginEdit}
                  onChange={(nextCurve: ToneCurveData) => onChangeAdjustment('toneCurve', nextCurve)}
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* 5. Accordion: COLOR */}
      <div className="lr-accordion" data-testid="photo-accordion-color">
        <button
          id="photo-accordion-color-btn"
          type="button"
          className="lr-accordion-trigger"
          aria-expanded={openColor}
          onClick={() => setOpenColor((v) => !v)}
        >
          {openColor ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          <span>Color</span>
        </button>

        {openColor && (
          <div className="lr-accordion-body">
            {/* White Balance dropdown + Eyedropper WB Picker */}
            <div className="lr-wb-row">
              <label htmlFor="photo-wb-select" className="lr-wb-label">
                White Balance
              </label>
              <select
                id="photo-wb-select"
                className="lr-inline-select"
                value={adj.whiteBalance ?? 'as-shot'}
                disabled={showBefore}
                onChange={(e) => void handleSelectWhiteBalance(e.target.value as WhiteBalancePreset)}
              >
                {WHITE_BALANCE_PRESETS.map((wb) => (
                  <option key={wb.id} value={wb.id}>
                    {wb.label}
                  </option>
                ))}
              </select>
              <button
                id="photo-wb-eyedropper-btn"
                type="button"
                className={`photo-icon-mini ${wbPickerActive ? 'active' : ''}`}
                aria-pressed={wbPickerActive}
                disabled={showBefore}
                onClick={onToggleWbPicker}
                title="Eyedropper White Balance Picker (click a neutral area on the photo)"
              >
                <Pipette size={12} />
              </button>
            </div>

            {wbPickerActive && (
              <div className="lr-hint-pill">
                Click any neutral gray/white pixel on the photo to set White Balance.
              </div>
            )}

            <div className="photo-slider-list">
              {COLOR_SLIDERS.map(renderSlider)}
            </div>

            {/* Expandable Color Mixer (HSL) */}
            <button
              id="photo-subpanel-mixer-btn"
              type="button"
              className={`lr-subpanel-row ${openMixer ? 'open' : ''}`}
              aria-expanded={openMixer}
              onClick={() => setOpenMixer((v) => !v)}
            >
              <span className="lr-subpanel-left">
                <Palette size={13} />
                <span>Color Mixer</span>
              </span>
              {openMixer ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
            </button>
            {openMixer && (
              <div className="lr-subpanel-content" data-testid="photo-hsl-mixer">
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
                <div className="photo-slider-list" style={{ marginTop: 6 }}>
                  {(
                    [
                      { k: 'h', label: 'Hue', cls: 'lr-track-hue' },
                      { k: 's', label: 'Saturation', cls: 'lr-track-saturation' },
                      { k: 'l', label: 'Luminance', cls: '' },
                    ] as const
                  ).map(({ k, label, cls }) => (
                    <div key={k} className="photo-slider-row lr-slider-row">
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
                        className={`photo-range lr-slider ${cls}`}
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Expandable Color Grading (3-Way Wheels) */}
            <button
              id="photo-subpanel-grading-btn"
              type="button"
              className={`lr-subpanel-row ${openGrading ? 'open' : ''}`}
              aria-expanded={openGrading}
              onClick={() => setOpenGrading((v) => !v)}
            >
              <span className="lr-subpanel-left">
                <CircleDot size={13} />
                <span>Color Grading</span>
              </span>
              {openGrading ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
            </button>
            {openGrading && (
              <div className="lr-subpanel-content">
                <ColorGradingWheels
                  value={adj.colorGrading}
                  disabled={showBefore}
                  onBeginEdit={onBeginEdit}
                  onChange={(nextCg) => onChangeAdjustment('colorGrading', nextCg)}
                />
              </div>
            )}
          </div>
        )}
      </div>

      {/* 6. Accordion: EFFECTS */}
      <div className="lr-accordion" data-testid="photo-accordion-effects">
        <button
          id="photo-accordion-effects-btn"
          type="button"
          className="lr-accordion-trigger"
          aria-expanded={openEffects}
          onClick={() => setOpenEffects((v) => !v)}
        >
          {openEffects ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          <span>Effects</span>
        </button>
        {openEffects && (
          <div className="lr-accordion-body">
            <div className="photo-slider-list">
              {EFFECTS_SLIDERS.map(renderSlider)}
            </div>
          </div>
        )}
      </div>

      {/* 7. Accordion: CREATIVE EFFECTS (moved from LUTs/Presets) */}
      <div className="lr-accordion" data-testid="photo-accordion-creative-effects">
        <button
          id="photo-accordion-creative-effects-btn"
          type="button"
          className="lr-accordion-trigger"
          aria-expanded={openCreativeEffects}
          onClick={() => setOpenCreativeEffects((v) => !v)}
        >
          {openCreativeEffects ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          <span>Creative Effects</span>
        </button>
        {openCreativeEffects && (
          <div className="lr-accordion-body">
            <div className="photo-slider-list">
              {CREATIVE_EFFECTS_SLIDERS.map((spec) => {
                const val = (adj[spec.key] as number | undefined) ?? 0;
                const isModified = val !== 0;
                return (
                  <div key={spec.key} className="photo-slider-row lr-slider-row">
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
                      onChange={(e) =>
                        onChangeAdjustment(spec.key, Number(e.target.value) as never)
                      }
                      className="photo-range lr-slider"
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
        )}
      </div>

      {/* 8. Accordion: DETAIL */}
      <div className="lr-accordion" data-testid="photo-accordion-detail">
        <button
          id="photo-accordion-detail-btn"
          type="button"
          className="lr-accordion-trigger"
          aria-expanded={openDetail}
          onClick={() => setOpenDetail((v) => !v)}
        >
          {openDetail ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          <span>Detail</span>
        </button>
        {openDetail && (
          <div className="lr-accordion-body">
            <div className="photo-slider-list">
              {DETAIL_SLIDERS.map(renderSlider)}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
