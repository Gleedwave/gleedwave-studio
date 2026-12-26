import { useRef, useState } from 'react';
import {
  Activity,
  RotateCcw,
  SplitSquareHorizontal,
  Sparkles,
  Upload,
  Wand2,
  Layers,
  Pipette,
} from 'lucide-react';
import { ColorWheel } from './ColorWheel';
import {
  DEFAULT_CHROMA_KEY,
  DEFAULT_COLOR_CURVES,
  DEFAULT_COLOR_GRADE,
  DEFAULT_COLOR_WHEEL,
  type ClipColorGrade,
  type ColorCurvesState,
  type CurvePoint,
  type ScopeMode,
  type VideoClip,
  type VideoMaskShape,
} from './types';
import type { SharedColorPreset } from '../lib/colorPresets';

type ColorDeckTab = 'primary' | 'curves' | 'luts' | 'chroma';
type CurveChannelId = keyof ColorCurvesState;

interface ColorGradingViewProps {
  viewerNode: React.ReactNode;
  scopeCanvasRef: React.RefObject<HTMLCanvasElement | null>;
  scopeMode: ScopeMode;
  onChangeScopeMode: (mode: ScopeMode) => void;
  splitWipeEnabled: boolean;
  splitWipePos: number;
  onToggleSplitWipe: () => void;
  onChangeSplitWipePos: (pct: number) => void;
  gradingTargetV1: VideoClip | null;
  sharedColorPresets: SharedColorPreset[];
  onPatchColor: (clipId: string, patch: Partial<ClipColorGrade>) => void;
  onPatchClip: (clipId: string, patch: Partial<VideoClip>, recordHistory?: boolean) => void;
  onResetAllGrade: (clipId: string) => void;
  onApplyPreset: (presetId: string | null) => void;
  onChangePresetIntensity: (intensity: number) => void;
  onImportCubeFile: (file: File) => void;
}

const CURVE_TABS: { id: CurveChannelId; label: string; stroke: string }[] = [
  { id: 'yrgb', label: 'YRGB Master', stroke: '#38bdf8' },
  { id: 'hueVsHue', label: 'Hue vs Hue', stroke: '#f472b6' },
  { id: 'hueVsSat', label: 'Hue vs Sat', stroke: '#facc15' },
  { id: 'hueVsLum', label: 'Hue vs Lum', stroke: '#34d399' },
];

const MASK_SHAPES: { id: VideoMaskShape; label: string }[] = [
  { id: 'none', label: 'None' },
  { id: 'linear', label: 'Linear' },
  { id: 'radial', label: 'Radial' },
  { id: 'rectangle', label: 'Rectangle' },
  { id: 'rounded', label: 'Rounded' },
  { id: 'circle', label: 'Circle' },
  { id: 'oval', label: 'Oval' },
];

export default function ColorGradingView({
  viewerNode,
  scopeCanvasRef,
  scopeMode,
  onChangeScopeMode,
  splitWipeEnabled,
  splitWipePos,
  onToggleSplitWipe,
  onChangeSplitWipePos,
  gradingTargetV1,
  sharedColorPresets,
  onPatchColor,
  onPatchClip,
  onResetAllGrade,
  onApplyPreset,
  onChangePresetIntensity,
  onImportCubeFile,
}: ColorGradingViewProps) {
  const [deckTab, setDeckTab] = useState<ColorDeckTab>('primary');
  const [curveChannel, setCurveChannel] = useState<CurveChannelId>('yrgb');
  const [draggingIdx, setDraggingIdx] = useState<number | null>(null);
  const cubeInputRef = useRef<HTMLInputElement | null>(null);
  const curveSvgRef = useRef<SVGSVGElement | null>(null);

  const grade = gradingTargetV1?.color ?? DEFAULT_COLOR_GRADE;
  const curves = grade.curves ?? DEFAULT_COLOR_CURVES;
  const activeCurvePts = curves[curveChannel] ?? DEFAULT_COLOR_CURVES[curveChannel];
  const chroma = grade.chromaKey ?? DEFAULT_CHROMA_KEY;

  const updateCurvePoint = (idx: number, clientX: number, clientY: number) => {
    if (!gradingTargetV1 || !curveSvgRef.current) return;
    const rect = curveSvgRef.current.getBoundingClientRect();
    const nx = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    const ny = Math.max(0, Math.min(1, 1 - (clientY - rect.top) / rect.height));
    const nextPts: CurvePoint[] = activeCurvePts.map((pt, i) => {
      if (i !== idx) return pt;
      const lockX = idx === 0 ? 0 : idx === activeCurvePts.length - 1 ? 1 : nx;
      return { x: Number(lockX.toFixed(3)), y: Number(ny.toFixed(3)) };
    });
    onPatchColor(gradingTargetV1.id, {
      curves: {
        ...curves,
        [curveChannel]: nextPts,
      },
    });
  };

  const curvePathD = activeCurvePts
    .map((pt, i) => {
      const px = pt.x * 240;
      const py = (1 - pt.y) * 130;
      return `${i === 0 ? 'M' : 'L'} ${px.toFixed(1)} ${py.toFixed(1)}`;
    })
    .join(' ');

  return (
    <div className="cut-color-page">
      <div className="cut-color-top">
        {viewerNode}

        <aside className="cut-scopes-panel" aria-label="Live Video Scopes">
          <div className="cut-inspector-head">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <Activity size={13} color="#38bdf8" /> Scopes
            </span>
            <div style={{ display: 'flex', gap: 3 }}>
              {(
                [
                  ['waveform', 'Wave'],
                  ['parade', 'Parade'],
                  ['vectorscope', 'Vector'],
                  ['histogram', 'Hist'],
                ] as const
              ).map(([id, label]) => (
                <button
                  key={id}
                  id={`scope-mode-${id}`}
                  type="button"
                  className={`cut-micro-btn ${scopeMode === id ? 'active' : ''}`}
                  onClick={() => onChangeScopeMode(id)}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="cut-scope-canvas-wrap">
            <canvas
              ref={scopeCanvasRef}
              width={310}
              height={196}
              className="cut-scope-canvas"
              aria-label={`Live ${scopeMode} video scope`}
            />
          </div>

          <div className="cut-color-scope-footer">
            <div className="cut-color-wipe-row">
              <button
                id="color-split-wipe-btn"
                type="button"
                className={`cut-micro-btn ${splitWipeEnabled ? 'active' : ''}`}
                onClick={onToggleSplitWipe}
                title="Compare Before (Original) vs After (Graded) live"
              >
                <SplitSquareHorizontal size={11} /> Before / After
              </button>
              {splitWipeEnabled && (
                <input
                  id="color-split-wipe-slider"
                  type="range"
                  min={5}
                  max={95}
                  value={splitWipePos}
                  onChange={(e) => onChangeSplitWipePos(Number(e.target.value))}
                  className="range-input"
                  style={{ flex: 1 }}
                  aria-label="Before and after split wipe position"
                />
              )}
            </div>

            <div className="cut-color-target-row">
              <span>
                Target:{' '}
                <strong>{gradingTargetV1 ? gradingTargetV1.name : 'Reference Bars'}</strong>
              </span>
              {gradingTargetV1 && (
                <button
                  id="color-reset-all-btn"
                  type="button"
                  className="cut-micro-btn"
                  onClick={() => onResetAllGrade(gradingTargetV1.id)}
                >
                  <RotateCcw size={11} /> Reset Grade
                </button>
              )}
            </div>
          </div>
        </aside>
      </div>

      {/* Resolve-Style Color Deck with Sub-Tabs */}
      <div className="cut-color-deck-pro">
        <div className="cut-color-deck-tabs" role="tablist" aria-label="Color grading tools">
          {(
            [
              ['primary', 'Primary Wheels & Sliders', Sparkles],
              ['curves', 'RGB & Hue Curves', Activity],
              ['luts', '3D LUTs (.cube) & Looks', Layers],
              ['chroma', 'Chroma Key & Masks', Wand2],
            ] as const
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              id={`color-deck-tab-${id}`}
              type="button"
              role="tab"
              aria-selected={deckTab === id}
              className={`cut-color-deck-tab ${deckTab === id ? 'active' : ''}`}
              onClick={() => setDeckTab(id)}
            >
              <Icon size={12} />
              <span>{label}</span>
            </button>
          ))}
        </div>

        {/* 1. Primary 4-Way Wheels (Lift / Gamma / Gain / Offset) + 15 Sliders */}
        {deckTab === 'primary' && (
          <div className="cut-color-primary-grid">
            <div className="cut-wheels-row four-wheels">
              <ColorWheel
                id="wheel-lift"
                label="Lift (Shadows)"
                value={grade.lift ?? DEFAULT_COLOR_WHEEL}
                onChange={(lift) =>
                  gradingTargetV1 && onPatchColor(gradingTargetV1.id, { lift })
                }
              />
              <ColorWheel
                id="wheel-gamma"
                label="Gamma (Midtones)"
                value={grade.gamma ?? DEFAULT_COLOR_WHEEL}
                onChange={(gamma) =>
                  gradingTargetV1 && onPatchColor(gradingTargetV1.id, { gamma })
                }
              />
              <ColorWheel
                id="wheel-gain"
                label="Gain (Highlights)"
                value={grade.gain ?? DEFAULT_COLOR_WHEEL}
                onChange={(gain) =>
                  gradingTargetV1 && onPatchColor(gradingTargetV1.id, { gain })
                }
              />
              <ColorWheel
                id="wheel-offset"
                label="Offset (Master)"
                value={grade.offset ?? DEFAULT_COLOR_WHEEL}
                onChange={(offset) =>
                  gradingTargetV1 && onPatchColor(gradingTargetV1.id, { offset })
                }
              />
            </div>

            <div className="cut-primary-sliders pro-15">
              {(
                [
                  ['exposure', 'Exposure', -2, 2, 0.05, 'EV'],
                  ['contrast', 'Contrast', 50, 160, 1, '%'],
                  ['pivot', 'Pivot', 15, 85, 1, '%'],
                  ['highlights', 'Highlights', -100, 100, 1, ''],
                  ['shadows', 'Shadows', -100, 100, 1, ''],
                  ['whites', 'Whites', -100, 100, 1, ''],
                  ['blacks', 'Blacks', -100, 100, 1, ''],
                  ['temperature', 'Temp', -100, 100, 1, ''],
                  ['tint', 'Tint', -100, 100, 1, ''],
                  ['saturation', 'Saturation', 0, 200, 1, '%'],
                  ['vibrance', 'Vibrance', -100, 100, 1, ''],
                  ['clarity', 'Clarity', -100, 100, 1, ''],
                  ['sharpen', 'Sharpen', 0, 100, 1, ''],
                  ['vignette', 'Vignette', 0, 100, 1, '%'],
                  ['grain', 'Film Grain', 0, 100, 1, '%'],
                ] as const
              ).map(([field, label, min, max, step, unit]) => {
                const rawVal = grade[field];
                const fallbackVal = DEFAULT_COLOR_GRADE[field] ?? 0;
                const val = typeof rawVal === 'number' ? rawVal : fallbackVal;
                return (
                  <label key={field} className="control-row">
                    <span className="control-label-row">
                      <span>{label}</span>
                      <span className="mono">
                        {field === 'exposure' ? val.toFixed(2) : val}
                        {unit}
                      </span>
                    </span>
                    <input
                      id={`color-slider-${field}`}
                      type="range"
                      min={min}
                      max={max}
                      step={step}
                      value={val}
                      disabled={!gradingTargetV1}
                      onChange={(e) =>
                        gradingTargetV1 &&
                        onPatchColor(gradingTargetV1.id, {
                          [field]: Number(e.target.value),
                        })
                      }
                      className="range-input"
                    />
                  </label>
                );
              })}
            </div>
          </div>
        )}

        {/* 2. RGB & Hue Spline Curves */}
        {deckTab === 'curves' && (
          <div className="cut-curves-panel">
            <div className="cut-curves-sidebar">
              {CURVE_TABS.map((ct) => (
                <button
                  key={ct.id}
                  id={`color-curve-tab-${ct.id}`}
                  type="button"
                  className={`cut-micro-btn ${curveChannel === ct.id ? 'active' : ''}`}
                  onClick={() => setCurveChannel(ct.id)}
                >
                  <span
                    style={{
                      width: 7,
                      height: 7,
                      borderRadius: 99,
                      background: ct.stroke,
                      display: 'inline-block',
                    }}
                  />
                  {ct.label}
                </button>
              ))}
              {gradingTargetV1 && (
                <button
                  id="color-curve-reset-btn"
                  type="button"
                  className="cut-micro-btn"
                  onClick={() =>
                    onPatchColor(gradingTargetV1.id, {
                      curves: {
                        ...curves,
                        [curveChannel]: DEFAULT_COLOR_CURVES[curveChannel].map((p) => ({
                          ...p,
                        })),
                      },
                    })
                  }
                >
                  <RotateCcw size={11} /> Reset Curve
                </button>
              )}
              <p className="cut-curves-hint">
                Drag control points vertically to shape tonal response or Hue shift live on the Program Monitor.
              </p>
            </div>

            <div className="cut-curve-svg-wrap">
              <svg
                ref={curveSvgRef}
                viewBox="0 0 240 130"
                className="cut-curve-svg"
                onPointerMove={(e) => {
                  if (draggingIdx !== null) {
                    updateCurvePoint(draggingIdx, e.clientX, e.clientY);
                  }
                }}
                onPointerUp={() => setDraggingIdx(null)}
                onPointerLeave={() => setDraggingIdx(null)}
              >
                {/* Reference grid */}
                {[0.25, 0.5, 0.75].map((f) => (
                  <g key={f}>
                    <line
                      x1={f * 240}
                      y1={0}
                      x2={f * 240}
                      y2={130}
                      stroke="rgba(148,163,184,0.18)"
                      strokeWidth="1"
                    />
                    <line
                      x1={0}
                      y1={f * 130}
                      x2={240}
                      y2={f * 130}
                      stroke="rgba(148,163,184,0.18)"
                      strokeWidth="1"
                    />
                  </g>
                ))}
                {/* Neutral reference line */}
                {curveChannel === 'yrgb' ? (
                  <line
                    x1={0}
                    y1={130}
                    x2={240}
                    y2={0}
                    stroke="rgba(148,163,184,0.3)"
                    strokeDasharray="3 3"
                  />
                ) : (
                  <line
                    x1={0}
                    y1={65}
                    x2={240}
                    y2={65}
                    stroke="rgba(148,163,184,0.3)"
                    strokeDasharray="3 3"
                  />
                )}
                <path
                  d={curvePathD}
                  fill="none"
                  stroke={
                    CURVE_TABS.find((t) => t.id === curveChannel)?.stroke ?? '#38bdf8'
                  }
                  strokeWidth="2.2"
                />
                {activeCurvePts.map((pt, idx) => (
                  <circle
                    key={idx}
                    cx={pt.x * 240}
                    cy={(1 - pt.y) * 130}
                    r={6}
                    fill="#0f172a"
                    stroke={
                      CURVE_TABS.find((t) => t.id === curveChannel)?.stroke ?? '#38bdf8'
                    }
                    strokeWidth="2"
                    style={{ cursor: 'ns-resize' }}
                    onPointerDown={(e) => {
                      e.currentTarget.setPointerCapture(e.pointerId);
                      setDraggingIdx(idx);
                    }}
                  />
                ))}
              </svg>
            </div>
          </div>
        )}

        {/* 3. Shared 3D LUTs (.cube) & Looks */}
        {deckTab === 'luts' && (
          <div className="cut-color-luts-panel">
            <input
              ref={cubeInputRef}
              type="file"
              accept=".cube"
              style={{ display: 'none' }}
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) onImportCubeFile(file);
                e.target.value = '';
              }}
            />
            <div className="cut-color-luts-bar">
              <button
                id="color-import-cube-btn"
                type="button"
                className="cut-micro-btn active"
                onClick={() => cubeInputRef.current?.click()}
              >
                <Upload size={11} /> Import .cube 3D LUT
              </button>
              <label className="cut-color-lut-intensity">
                <span>LUT Intensity</span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={gradingTargetV1?.colorPresetIntensity ?? 100}
                  disabled={!gradingTargetV1}
                  onChange={(e) => onChangePresetIntensity(Number(e.target.value))}
                  className="range-input"
                />
                <span className="mono">{gradingTargetV1?.colorPresetIntensity ?? 100}%</span>
              </label>
            </div>
            <div className="cut-color-luts-grid">
              <button
                type="button"
                className={`cut-lut-card ${!gradingTargetV1?.colorPresetId ? 'active' : ''}`}
                onClick={() => onApplyPreset(null)}
              >
                <span className="cut-lut-swatch" style={{ background: 'linear-gradient(135deg,#94a3b8,#1e293b)' }} />
                <span>None (Neutral)</span>
              </button>
              {sharedColorPresets.map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  className={`cut-lut-card ${gradingTargetV1?.colorPresetId === preset.id ? 'active' : ''}`}
                  onClick={() => onApplyPreset(preset.id)}
                >
                  <span
                    className="cut-lut-swatch"
                    style={{
                      background: `linear-gradient(135deg, ${preset.swatch[0]}, ${preset.swatch[1]}, ${preset.swatch[2]})`,
                    }}
                  />
                  <span>{preset.name}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* 4. Chroma Key (Green Screen) & Opacity Masks */}
        {deckTab === 'chroma' && (
          <div className="cut-chroma-mask-grid">
            <div className="cut-chroma-box">
              <div className="cut-chroma-head">
                <strong>Chroma Key (Green Screen)</strong>
                <label className="vn-check-row">
                  <input
                    id="color-chroma-enable"
                    type="checkbox"
                    checked={chroma.enabled}
                    disabled={!gradingTargetV1}
                    onChange={(e) =>
                      gradingTargetV1 &&
                      onPatchColor(gradingTargetV1.id, {
                        chromaKey: { ...chroma, enabled: e.target.checked },
                      })
                    }
                  />
                  <span>Enabled</span>
                </label>
              </div>
              <div className="cut-chroma-controls">
                <label className="cut-chroma-color-row">
                  <Pipette size={12} />
                  <span>Key Color</span>
                  <input
                    id="color-chroma-picker"
                    type="color"
                    value={chroma.color}
                    disabled={!gradingTargetV1}
                    onChange={(e) =>
                      gradingTargetV1 &&
                      onPatchColor(gradingTargetV1.id, {
                        chromaKey: { ...chroma, color: e.target.value, enabled: true },
                      })
                    }
                  />
                  <span className="mono">{chroma.color}</span>
                </label>
                <label className="control-row">
                  <span className="control-label-row">
                    <span>Threshold / Similarity</span>
                    <span className="mono">{chroma.threshold}%</span>
                  </span>
                  <input
                    type="range"
                    min={5}
                    max={95}
                    value={chroma.threshold}
                    disabled={!gradingTargetV1}
                    onChange={(e) =>
                      gradingTargetV1 &&
                      onPatchColor(gradingTargetV1.id, {
                        chromaKey: { ...chroma, threshold: Number(e.target.value) },
                      })
                    }
                    className="range-input"
                  />
                </label>
                <label className="control-row">
                  <span className="control-label-row">
                    <span>Edge Feather</span>
                    <span className="mono">{chroma.feather}%</span>
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={chroma.feather}
                    disabled={!gradingTargetV1}
                    onChange={(e) =>
                      gradingTargetV1 &&
                      onPatchColor(gradingTargetV1.id, {
                        chromaKey: { ...chroma, feather: Number(e.target.value) },
                      })
                    }
                    className="range-input"
                  />
                </label>
              </div>
            </div>

            <div className="cut-chroma-box">
              <div className="cut-chroma-head">
                <strong>Opacity Masks</strong>
                <label className="vn-check-row">
                  <input
                    id="color-mask-invert"
                    type="checkbox"
                    checked={Boolean(gradingTargetV1?.maskInvert)}
                    disabled={!gradingTargetV1}
                    onChange={(e) =>
                      gradingTargetV1 &&
                      onPatchClip(
                        gradingTargetV1.id,
                        { maskInvert: e.target.checked },
                        true,
                      )
                    }
                  />
                  <span>Invert</span>
                </label>
              </div>
              <div className="cut-mask-pills">
                {MASK_SHAPES.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className={`cut-micro-btn ${(gradingTargetV1?.maskShape ?? 'none') === m.id ? 'active' : ''}`}
                    disabled={!gradingTargetV1}
                    onClick={() =>
                      gradingTargetV1 &&
                      onPatchClip(gradingTargetV1.id, { maskShape: m.id }, true)
                    }
                  >
                    {m.label}
                  </button>
                ))}
              </div>
              <label className="control-row" style={{ marginTop: 6 }}>
                <span className="control-label-row">
                  <span>Mask Feather</span>
                  <span className="mono">{gradingTargetV1?.maskFeather ?? 12}%</span>
                </span>
                <input
                  type="range"
                  min={0}
                  max={100}
                  value={gradingTargetV1?.maskFeather ?? 12}
                  disabled={!gradingTargetV1}
                  onChange={(e) =>
                    gradingTargetV1 &&
                    onPatchClip(
                      gradingTargetV1.id,
                      { maskFeather: Number(e.target.value) },
                      false,
                    )
                  }
                  className="range-input"
                />
              </label>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
