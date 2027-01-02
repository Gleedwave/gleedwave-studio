import React, { useCallback, useState } from 'react';
import {
  Activity,
  BarChart3,
  Circle,
  CircleDot,
  Contrast as InvertIcon,
  Droplets,
  Eye,
  EyeOff,
  Hexagon,
  PenTool,
  Pipette,
  RotateCcw,
  Slash,
  Sliders,
  Square,
  SunMedium,
} from 'lucide-react';
import {
  DEFAULT_COLOR_SLICE,
  DEFAULT_COLOR_WARPER,
  DEFAULT_COLOR_WHEEL,
  DEFAULT_CUSTOM_CURVES,
  DEFAULT_HSL_QUALIFIER,
  DEFAULT_LOG_WHEELS,
  type ClipColorGrade,
  type HslQualifierState,
  type VideoClip,
  type VideoMaskShape,
} from './types';
import { ResolveColorWheel, ScrubPill } from './ResolveColorInspector';
import { PrimariesColorBars } from '../components/cut/color/PrimariesColorBars';
import { PrimariesLogWheels } from '../components/cut/color/PrimariesLogWheels';
import { CurvesCustomPanel } from '../components/cut/color/CurvesCustomPanel';
import { ColorSlicePanel } from '../components/cut/color/ColorSlicePanel';
import { ColorWarperPanel } from '../components/cut/color/ColorWarperPanel';

export interface ResolveColorDockProps {
  clip: VideoClip | null;
  grade: ClipColorGrade;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  imageRef: React.RefObject<HTMLImageElement | null>;
  playhead: number;
  shuttleRate: number;
  scopeRedrawTick?: number;
  onPatchColor: (clipId: string, patch: Partial<ClipColorGrade>, recordHistory?: boolean) => void;
  onResetGrade: (clipId: string) => void;
  onPatchClip: (clipId: string, patch: Partial<VideoClip>, recordHistory?: boolean) => void;
  onRecordHistory?: () => void;
}

type ColorToolTab =
  | 'primaries'
  | 'curves'
  | 'colorslice'
  | 'warper'
  | 'qualifier'
  | 'window';

type PrimariesSubMode = 'wheels' | 'bars' | 'log';

type WindowShapeRow = {
  id: 'linear' | 'circle' | 'polygon' | 'curve' | 'gradient';
  label: string;
  maskShape: VideoMaskShape;
  icon: typeof Square;
};

const WINDOW_ROWS: WindowShapeRow[] = [
  { id: 'linear', label: 'Linear', maskShape: 'rectangle', icon: Square },
  { id: 'circle', label: 'Circle', maskShape: 'circle', icon: Circle },
  { id: 'polygon', label: 'Polygon', maskShape: 'rounded', icon: Slash },
  { id: 'curve', label: 'Curve', maskShape: 'oval', icon: PenTool },
  { id: 'gradient', label: 'Gradient', maskShape: 'linear', icon: SunMedium },
];

export const ResolveColorDock: React.FC<ResolveColorDockProps> = ({
  clip,
  grade,
  videoRef,
  imageRef,
  playhead,
  scopeRedrawTick = 0,
  onPatchColor,
  onResetGrade,
  onPatchClip,
  onRecordHistory,
}) => {
  const [activeTool, setActiveTool] = useState<ColorToolTab>('primaries');
  const [primariesSub, setPrimariesSub] = useState<PrimariesSubMode>('wheels');

  // Power Window local transform/softness state
  const [winSize, setWinSize] = useState(50);
  const [winAspect, setWinAspect] = useState(50);
  const [winPan, setWinPan] = useState(50);
  const [winTilt, setWinTilt] = useState(50);
  const [winRotate, setWinRotate] = useState(0);
  const [winOpacity, setWinOpacity] = useState(100);
  const [soft2, setSoft2] = useState(50);
  const [soft3, setSoft3] = useState(50);
  const [soft4, setSoft4] = useState(50);
  const [softInside, setSoftInside] = useState(50);
  const [softOutside, setSoftOutside] = useState(50);

  const disabled = !clip;

  const patchColor = useCallback(
    (patch: Partial<ClipColorGrade>, record = false) => {
      if (!clip) return;
      onPatchColor(clip.id, patch, record);
    },
    [clip, onPatchColor],
  );

  const patchQual = useCallback(
    (patch: Partial<HslQualifierState>) => {
      if (!clip) return;
      const prev = clip.hslQualifier ?? DEFAULT_HSL_QUALIFIER;
      onPatchClip(clip.id, { hslQualifier: { ...prev, ...patch } }, false);
    },
    [clip, onPatchClip],
  );

  // Resolve primary display mappings
  const contrastDisp = Number((grade.contrast / 100).toFixed(3));
  const pivotDisp = Number(((grade.pivot ?? 43.5) / 100).toFixed(3));
  const midDetailDisp = grade.midDetail ?? grade.clarity ?? 0;
  const colorBoostDisp = grade.colorBoost ?? grade.vibrance ?? 0;
  const satDisp = Number((grade.saturation / 2).toFixed(2));
  const hueDisp = Number((50 + ((grade.hue ?? 0) / 180) * 50).toFixed(2));
  const lumMixDisp = grade.lumMix ?? 100;

  const logWheels = grade.logWheels ?? DEFAULT_LOG_WHEELS;
  const customCurves = grade.customCurves ?? DEFAULT_CUSTOM_CURVES;
  const colorSlice = grade.colorSlice ?? DEFAULT_COLOR_SLICE;
  const colorWarper = grade.colorWarper ?? DEFAULT_COLOR_WARPER;
  const qualifier: HslQualifierState = {
    ...DEFAULT_HSL_QUALIFIER,
    ...(clip?.hslQualifier ?? {}),
  };

  const activeMaskShape: VideoMaskShape = clip?.maskShape ?? 'none';
  const activeMaskFeather = clip?.maskFeather ?? 4.13;
  const activeMaskInvert = Boolean(clip?.maskInvert);

  const resetWindow = () => {
    setWinSize(50);
    setWinAspect(50);
    setWinPan(50);
    setWinTilt(50);
    setWinRotate(0);
    setWinOpacity(100);
    setSoft2(50);
    setSoft3(50);
    setSoft4(50);
    setSoftInside(50);
    setSoftOutside(50);
    if (clip) {
      onRecordHistory?.();
      onPatchClip(clip.id, { maskShape: 'none', maskInvert: false, maskFeather: 0 }, false);
    }
  };

  const panelTitle =
    activeTool === 'primaries'
      ? primariesSub === 'wheels'
        ? 'Primaries - Color Wheels'
        : primariesSub === 'bars'
          ? 'Primaries - Color Bars'
          : 'Primaries - Log Wheels'
      : activeTool === 'curves'
        ? 'Curves - Custom'
        : activeTool === 'colorslice'
          ? 'ColorSlice'
          : activeTool === 'warper'
            ? 'Color Warper - Chroma Warp'
            : activeTool === 'qualifier'
              ? 'Qualifier - HSL'
              : 'Window';

  return (
    <div className="r21-color-deck" data-testid="resolve-color-dock">
      {/* Main Horizontal Tool Icon Bar (matching Pictures 4–6) */}
      <div
        className="r21-cd-toolbar"
        role="tablist"
        aria-label="Color Grading Panels"
        data-testid="color-tool-bar"
      >
        {(
          [
            { id: 'primaries', label: 'Primaries', icon: CircleDot },
            { id: 'curves', label: 'Curves', icon: Activity },
            { id: 'colorslice', label: 'ColorSlice', icon: Droplets },
            { id: 'warper', label: 'Color Warper', icon: Hexagon },
            { id: 'qualifier', label: 'Qualifier', icon: Pipette },
            { id: 'window', label: 'Window', icon: Sliders },
          ] as const
        ).map(({ id, label, icon: Icon }) => {
          const isActive = activeTool === id;
          return (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={isActive}
              data-testid={`color-tool-${id}`}
              className={`r21-cd-tool-btn ${isActive ? 'active' : ''}`}
              title={label}
              onClick={() => setActiveTool(id)}
            >
              <Icon size={14} />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* Sub-header Bar: Active Panel Title + Primaries Sub-switcher (Pictures 1, 2, 3) + Reset */}
      <div className="r21-cd-head" data-testid="color-panel-header">
        <span className="r21-cd-title" data-testid="color-panel-title">
          {panelTitle}
        </span>

        <div className="r21-cd-head-right">
          {activeTool === 'primaries' && (
            <div
              className="r21-primaries-subswitch"
              role="group"
              aria-label="Primaries Mode"
              data-testid="primaries-sub-switcher"
            >
              <button
                type="button"
                data-testid="primaries-sub-wheels"
                className={`r21-sub-btn ${primariesSub === 'wheels' ? 'active' : ''}`}
                title="Primaries - Color Wheels"
                aria-label="Primaries Color Wheels"
                onClick={() => setPrimariesSub('wheels')}
              >
                <CircleDot size={13} />
              </button>
              <button
                type="button"
                data-testid="primaries-sub-bars"
                className={`r21-sub-btn ${primariesSub === 'bars' ? 'active' : ''}`}
                title="Primaries - Color Bars"
                aria-label="Primaries Color Bars"
                onClick={() => setPrimariesSub('bars')}
              >
                <BarChart3 size={13} />
              </button>
              <button
                type="button"
                data-testid="primaries-sub-log"
                className={`r21-sub-btn ${primariesSub === 'log' ? 'active' : ''}`}
                title="Primaries - Log Wheels"
                aria-label="Primaries Log Wheels"
                onClick={() => setPrimariesSub('log')}
              >
                <span className="r21-sub-log-badge">LOG</span>
              </button>
            </div>
          )}

          <button
            type="button"
            className="r21-col-icon-btn"
            data-testid="color-panel-reset"
            title="Reset Active Grade"
            aria-label="Reset Active Grade"
            disabled={disabled}
            onClick={() => {
              if (!clip) return;
              if (activeTool === 'window') {
                resetWindow();
              } else if (activeTool === 'qualifier') {
                onRecordHistory?.();
                onPatchClip(clip.id, { hslQualifier: { ...DEFAULT_HSL_QUALIFIER } }, false);
              } else if (activeTool === 'curves') {
                onRecordHistory?.();
                patchColor({
                  customCurves: {
                    ...DEFAULT_CUSTOM_CURVES,
                    y: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
                    r: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
                    g: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
                    b: [{ x: 0, y: 0 }, { x: 1, y: 1 }],
                  },
                });
              } else if (activeTool === 'colorslice') {
                onRecordHistory?.();
                patchColor({ colorSlice: structuredClone(DEFAULT_COLOR_SLICE) });
              } else if (activeTool === 'warper') {
                onRecordHistory?.();
                patchColor({ colorWarper: { ...DEFAULT_COLOR_WARPER, pins: [] } });
              } else {
                onResetGrade(clip.id);
              }
            }}
          >
            <RotateCcw size={11} />
          </button>
        </div>
      </div>

      {/* Main Panel Body */}
      <div className="r21-cd-body">
        {/* ================================================================
         * PANEL 1–3: PRIMARIES (Color Wheels | Color Bars | Log Wheels)
         * ================================================================ */}
        {activeTool === 'primaries' && (
          <div className="r21-cd-primaries-wrap" data-testid="color-dock-primaries">
            {/* Top Scrubbable Row (swaps Mid/Detail for Low/High Range in Log mode) */}
            <div className={`r21-cd-top-bar ${primariesSub === 'log' ? 'cols-6' : 'cols-5'}`}>
              <ScrubPill
                id="color-dock-temp"
                label="Temp"
                value={grade.temperature}
                defaultValue={0}
                min={-100}
                max={100}
                step={0.5}
                decimals={1}
                disabled={disabled}
                onStartEdit={onRecordHistory}
                onChange={(v) => patchColor({ temperature: v }, false)}
              />
              <ScrubPill
                id="color-dock-tint"
                label="Tint"
                value={grade.tint}
                defaultValue={0}
                min={-100}
                max={100}
                step={0.5}
                decimals={2}
                disabled={disabled}
                onStartEdit={onRecordHistory}
                onChange={(v) => patchColor({ tint: v }, false)}
              />
              <ScrubPill
                id="color-dock-contrast"
                label="Contrast"
                value={contrastDisp}
                defaultValue={1.0}
                min={0.5}
                max={1.6}
                step={0.005}
                decimals={3}
                disabled={disabled}
                onStartEdit={onRecordHistory}
                onChange={(v) => patchColor({ contrast: Math.round(v * 100) }, false)}
              />
              <ScrubPill
                id="color-dock-pivot"
                label="Pivot"
                value={pivotDisp}
                defaultValue={0.435}
                min={0}
                max={1}
                step={0.005}
                decimals={3}
                disabled={disabled}
                onStartEdit={onRecordHistory}
                onChange={(v) => patchColor({ pivot: Number((v * 100).toFixed(1)) }, false)}
              />
              {primariesSub === 'log' ? (
                <>
                  <ScrubPill
                    id="color-dock-low-range"
                    label="↓ Range"
                    value={logWheels.lowRange}
                    defaultValue={0.333}
                    min={0.05}
                    max={0.9}
                    step={0.005}
                    decimals={3}
                    disabled={disabled}
                    onStartEdit={onRecordHistory}
                    onChange={(v) =>
                      patchColor({ logWheels: { ...logWheels, lowRange: v } }, false)
                    }
                  />
                  <ScrubPill
                    id="color-dock-high-range"
                    label="↑ Range"
                    value={logWheels.highRange}
                    defaultValue={0.55}
                    min={0.1}
                    max={0.98}
                    step={0.005}
                    decimals={3}
                    disabled={disabled}
                    onStartEdit={onRecordHistory}
                    onChange={(v) =>
                      patchColor({ logWheels: { ...logWheels, highRange: v } }, false)
                    }
                  />
                </>
              ) : (
                <ScrubPill
                  id="color-dock-mid-detail"
                  label="Mid/Detail"
                  value={midDetailDisp}
                  defaultValue={0}
                  min={-100}
                  max={100}
                  step={1}
                  decimals={2}
                  disabled={disabled}
                  onStartEdit={onRecordHistory}
                  onChange={(v) => patchColor({ midDetail: v, clarity: v }, false)}
                />
              )}
            </div>

            {/* Center: Wheels (Picture 1) | Bars (Picture 2) | Log Wheels (Picture 3) */}
            {primariesSub === 'wheels' && (
              <div className="r21-cd-wheels-row" data-testid="color-dock-wheels-row">
                <ResolveColorWheel
                  id="color-dock-wheel-lift"
                  label="Lift"
                  value={grade.lift ?? DEFAULT_COLOR_WHEEL}
                  disabled={disabled}
                  onStartEdit={onRecordHistory}
                  onChange={(next) => patchColor({ lift: next }, false)}
                />
                <ResolveColorWheel
                  id="color-dock-wheel-gamma"
                  label="Gamma"
                  value={grade.gamma ?? DEFAULT_COLOR_WHEEL}
                  disabled={disabled}
                  onStartEdit={onRecordHistory}
                  onChange={(next) => patchColor({ gamma: next }, false)}
                />
                <ResolveColorWheel
                  id="color-dock-wheel-gain"
                  label="Gain"
                  value={grade.gain ?? DEFAULT_COLOR_WHEEL}
                  disabled={disabled}
                  onStartEdit={onRecordHistory}
                  onChange={(next) => patchColor({ gain: next }, false)}
                />
                <ResolveColorWheel
                  id="color-dock-wheel-offset"
                  label="Offset"
                  value={grade.offset ?? DEFAULT_COLOR_WHEEL}
                  disabled={disabled}
                  onStartEdit={onRecordHistory}
                  onChange={(next) => patchColor({ offset: next }, false)}
                />
              </div>
            )}

            {primariesSub === 'bars' && (
              <PrimariesColorBars
                lift={grade.lift ?? DEFAULT_COLOR_WHEEL}
                gamma={grade.gamma ?? DEFAULT_COLOR_WHEEL}
                gain={grade.gain ?? DEFAULT_COLOR_WHEEL}
                offset={grade.offset ?? DEFAULT_COLOR_WHEEL}
                disabled={disabled}
                onStartEdit={onRecordHistory}
                onChangeLift={(next) => patchColor({ lift: next }, false)}
                onChangeGamma={(next) => patchColor({ gamma: next }, false)}
                onChangeGain={(next) => patchColor({ gain: next }, false)}
                onChangeOffset={(next) => patchColor({ offset: next }, false)}
              />
            )}

            {primariesSub === 'log' && (
              <PrimariesLogWheels
                logWheels={logWheels}
                offset={grade.offset ?? DEFAULT_COLOR_WHEEL}
                disabled={disabled}
                onStartEdit={onRecordHistory}
                onChangeLog={(patch) =>
                  patchColor({ logWheels: { ...logWheels, ...patch } }, false)
                }
                onChangeOffset={(next) => patchColor({ offset: next }, false)}
              />
            )}

            {/* Bottom Scrubbable Row */}
            <div className="r21-cd-bottom-bar">
              {primariesSub === 'log' && (
                <ScrubPill
                  label="Mid Details"
                  value={midDetailDisp}
                  defaultValue={0}
                  min={-100}
                  max={100}
                  step={1}
                  decimals={2}
                  disabled={disabled}
                  onStartEdit={onRecordHistory}
                  onChange={(v) => patchColor({ midDetail: v, clarity: v }, false)}
                />
              )}
              <ScrubPill
                label="Color Boost"
                value={colorBoostDisp}
                defaultValue={0}
                min={-100}
                max={100}
                step={1}
                decimals={2}
                disabled={disabled}
                onStartEdit={onRecordHistory}
                onChange={(v) => patchColor({ colorBoost: v, vibrance: v }, false)}
              />
              <ScrubPill
                label="Shadows"
                value={grade.shadows}
                defaultValue={0}
                min={-100}
                max={100}
                step={1}
                decimals={2}
                disabled={disabled}
                onStartEdit={onRecordHistory}
                onChange={(v) => patchColor({ shadows: v }, false)}
              />
              <ScrubPill
                label="Highlights"
                value={grade.highlights}
                defaultValue={0}
                min={-100}
                max={100}
                step={1}
                decimals={2}
                disabled={disabled}
                onStartEdit={onRecordHistory}
                onChange={(v) => patchColor({ highlights: v }, false)}
              />
              <ScrubPill
                label="Saturation"
                value={satDisp}
                defaultValue={50}
                min={0}
                max={100}
                step={0.5}
                decimals={2}
                disabled={disabled}
                onStartEdit={onRecordHistory}
                onChange={(v) => patchColor({ saturation: Math.round(v * 2) }, false)}
              />
              <ScrubPill
                label="Hue"
                value={hueDisp}
                defaultValue={50}
                min={0}
                max={100}
                step={0.5}
                decimals={2}
                disabled={disabled}
                onStartEdit={onRecordHistory}
                onChange={(v) => patchColor({ hue: Math.round(((v - 50) / 50) * 180) }, false)}
              />
              {primariesSub !== 'log' && (
                <ScrubPill
                  label="Lum Mix"
                  value={lumMixDisp}
                  defaultValue={100}
                  min={0}
                  max={100}
                  step={1}
                  decimals={2}
                  disabled={disabled}
                  onStartEdit={onRecordHistory}
                  onChange={(v) => patchColor({ lumMix: v }, false)}
                />
              )}
            </div>
          </div>
        )}

        {/* ================================================================
         * PANEL 4: CURVES - CUSTOM
         * ================================================================ */}
        {activeTool === 'curves' && (
          <CurvesCustomPanel
            clip={clip}
            curves={customCurves}
            videoRef={videoRef}
            imageRef={imageRef}
            playhead={playhead}
            scopeRedrawTick={scopeRedrawTick}
            disabled={disabled}
            onStartEdit={onRecordHistory}
            onChange={(next) => patchColor({ customCurves: next }, false)}
          />
        )}

        {/* ================================================================
         * PANEL 5: COLORSLICE
         * ================================================================ */}
        {activeTool === 'colorslice' && (
          <ColorSlicePanel
            colorSlice={colorSlice}
            disabled={disabled}
            onStartEdit={onRecordHistory}
            onChange={(next) => patchColor({ colorSlice: next }, false)}
          />
        )}

        {/* ================================================================
         * PANEL 6: COLOR WARPER - CHROMA WARP
         * ================================================================ */}
        {activeTool === 'warper' && (
          <ColorWarperPanel
            clip={clip}
            warper={colorWarper}
            videoRef={videoRef}
            imageRef={imageRef}
            playhead={playhead}
            scopeRedrawTick={scopeRedrawTick}
            disabled={disabled}
            onStartEdit={onRecordHistory}
            onChange={(next) => patchColor({ colorWarper: next }, false)}
          />
        )}

        {/* ================================================================
         * QUALIFIER (HSL Secondary Selection)
         * ================================================================ */}
        {activeTool === 'qualifier' && (
          <div className="r21-cd-qual-panel" data-testid="color-dock-qualifier">
            <div className="r21-cd-qual-bar">
              <label className="r21-cd-qual-toggle">
                <input
                  type="checkbox"
                  checked={qualifier.enabled}
                  disabled={disabled}
                  onChange={(e) => {
                    onRecordHistory?.();
                    patchQual({ enabled: e.target.checked });
                  }}
                />
                <span>Enable HSL Qualifier</span>
              </label>
              <label className="r21-cd-qual-toggle">
                <input
                  type="checkbox"
                  checked={qualifier.highlightMask}
                  disabled={disabled || !qualifier.enabled}
                  onChange={(e) => {
                    onRecordHistory?.();
                    patchQual({ highlightMask: e.target.checked });
                  }}
                />
                <span>Highlight Matte</span>
              </label>
            </div>
            <div className="r21-cd-qual-grid">
              <ScrubPill
                label="Hue Center"
                value={qualifier.hueCenter}
                defaultValue={180}
                min={0}
                max={360}
                step={1}
                decimals={1}
                disabled={disabled}
                onStartEdit={onRecordHistory}
                onChange={(v) => patchQual({ enabled: true, hueCenter: v })}
              />
              <ScrubPill
                label="Hue Width"
                value={qualifier.hueWidth}
                defaultValue={100}
                min={10}
                max={180}
                step={1}
                decimals={1}
                disabled={disabled}
                onStartEdit={onRecordHistory}
                onChange={(v) => patchQual({ enabled: true, hueWidth: v })}
              />
              <ScrubPill
                label="Sat Min"
                value={qualifier.satMin}
                defaultValue={0}
                min={0}
                max={100}
                step={1}
                decimals={1}
                disabled={disabled}
                onStartEdit={onRecordHistory}
                onChange={(v) => patchQual({ enabled: true, satMin: v })}
              />
              <ScrubPill
                label="Sat Max"
                value={qualifier.satMax}
                defaultValue={100}
                min={0}
                max={100}
                step={1}
                decimals={1}
                disabled={disabled}
                onStartEdit={onRecordHistory}
                onChange={(v) => patchQual({ enabled: true, satMax: v })}
              />
              <ScrubPill
                label="Lum Min"
                value={qualifier.lumMin}
                defaultValue={0}
                min={0}
                max={100}
                step={1}
                decimals={1}
                disabled={disabled}
                onStartEdit={onRecordHistory}
                onChange={(v) => patchQual({ enabled: true, lumMin: v })}
              />
              <ScrubPill
                label="Lum Max"
                value={qualifier.lumMax}
                defaultValue={100}
                min={0}
                max={100}
                step={1}
                decimals={1}
                disabled={disabled}
                onStartEdit={onRecordHistory}
                onChange={(v) => patchQual({ enabled: true, lumMax: v })}
              />
              <ScrubPill
                label="Hue Shift"
                value={qualifier.hueShift}
                defaultValue={0}
                min={-180}
                max={180}
                step={1}
                decimals={1}
                disabled={disabled}
                onStartEdit={onRecordHistory}
                onChange={(v) => patchQual({ enabled: true, hueShift: v })}
              />
              <ScrubPill
                label="Sat Boost"
                value={qualifier.satBoost}
                defaultValue={0}
                min={-100}
                max={100}
                step={1}
                decimals={1}
                disabled={disabled}
                onStartEdit={onRecordHistory}
                onChange={(v) => patchQual({ enabled: true, satBoost: v })}
              />
              <ScrubPill
                label="Lum Shift"
                value={qualifier.lumShift}
                defaultValue={0}
                min={-100}
                max={100}
                step={1}
                decimals={1}
                disabled={disabled}
                onStartEdit={onRecordHistory}
                onChange={(v) => patchQual({ enabled: true, lumShift: v })}
              />
            </div>
          </div>
        )}

        {/* ================================================================
         * WINDOW (Power Window Shapes, Transform & Softness)
         * ================================================================ */}
        {activeTool === 'window' && (
          <div className="r21-cd-window-wrap" data-testid="color-dock-window">
            <div className="r21-cd-win-bar">
              <div className="r21-cd-win-shapes">
                {WINDOW_ROWS.map(({ id, label, maskShape, icon: Icon }) => {
                  const active = activeMaskShape === maskShape;
                  return (
                    <button
                      key={id}
                      type="button"
                      className={`r21-cd-win-btn ${active ? 'active' : ''}`}
                      disabled={disabled}
                      onClick={() => {
                        if (!clip) return;
                        onRecordHistory?.();
                        onPatchClip(
                          clip.id,
                          { maskShape: active ? 'none' : maskShape },
                          false,
                        );
                      }}
                    >
                      <Icon size={11} />
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
              <button
                type="button"
                className="r21-cd-win-del"
                disabled={disabled || activeMaskShape === 'none'}
                onClick={() => {
                  if (!clip) return;
                  onRecordHistory?.();
                  onPatchClip(clip.id, { maskShape: 'none' }, false);
                }}
              >
                Delete
              </button>
            </div>

            <div className="r21-cd-win-split">
              <div className="r21-cd-win-layers">
                {WINDOW_ROWS.map(({ id, label, maskShape, icon: Icon }) => {
                  const active = activeMaskShape === maskShape;
                  return (
                    <div
                      key={id}
                      className={`r21-cd-win-row ${active ? 'active' : ''}`}
                      onClick={() => {
                        if (!clip) return;
                        onRecordHistory?.();
                        onPatchClip(
                          clip.id,
                          { maskShape: active ? 'none' : maskShape },
                          false,
                        );
                      }}
                    >
                      <Icon size={12} className="r21-cd-win-row-ico" />
                      <span className="r21-cd-win-row-lbl">{label}</span>
                      <button
                        type="button"
                        className={`r21-col-icon-btn ${active ? 'active' : ''}`}
                        title={active ? `Disable ${label} Window` : `Enable ${label} Window`}
                        disabled={disabled}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!clip) return;
                          onRecordHistory?.();
                          onPatchClip(
                            clip.id,
                            { maskShape: active ? 'none' : maskShape },
                            false,
                          );
                        }}
                      >
                        {active ? <Eye size={10} /> : <EyeOff size={10} />}
                      </button>
                      <button
                        type="button"
                        className={`r21-col-icon-btn ${active && activeMaskInvert ? 'active' : ''}`}
                        title="Invert Window Mask"
                        disabled={disabled || !active}
                        onClick={(e) => {
                          e.stopPropagation();
                          if (!clip) return;
                          onRecordHistory?.();
                          onPatchClip(clip.id, { maskInvert: !activeMaskInvert }, false);
                        }}
                      >
                        <InvertIcon size={10} />
                      </button>
                    </div>
                  );
                })}
              </div>

              <div className="r21-cd-win-params">
                <div className="r21-cd-param-group">
                  <div className="r21-cd-param-title">Transform</div>
                  <div className="r21-cd-param-grid">
                    <ScrubPill label="Size" value={winSize} defaultValue={50} min={1} max={100} step={0.5} decimals={2} disabled={disabled} onChange={setWinSize} />
                    <ScrubPill label="Aspect" value={winAspect} defaultValue={50} min={1} max={100} step={0.5} decimals={2} disabled={disabled} onChange={setWinAspect} />
                    <ScrubPill label="Pan" value={winPan} defaultValue={50} min={0} max={100} step={0.5} decimals={2} disabled={disabled} onChange={setWinPan} />
                    <ScrubPill label="Tilt" value={winTilt} defaultValue={50} min={0} max={100} step={0.5} decimals={2} disabled={disabled} onChange={setWinTilt} />
                    <ScrubPill label="Rotate" value={winRotate} defaultValue={0} min={-180} max={180} step={0.5} decimals={2} disabled={disabled} onChange={setWinRotate} />
                    <ScrubPill label="Opacity" value={winOpacity} defaultValue={100} min={0} max={100} step={1} decimals={2} disabled={disabled} onChange={setWinOpacity} />
                  </div>
                </div>
                <div className="r21-cd-param-group">
                  <div className="r21-cd-param-title">Softness</div>
                  <div className="r21-cd-param-grid">
                    <ScrubPill
                      label="Soft 1"
                      value={activeMaskFeather}
                      defaultValue={0}
                      min={0}
                      max={100}
                      step={0.5}
                      decimals={2}
                      disabled={disabled}
                      onStartEdit={onRecordHistory}
                      onChange={(v) => {
                        if (clip) onPatchClip(clip.id, { maskFeather: v }, false);
                      }}
                    />
                    <ScrubPill label="Soft 2" value={soft2} defaultValue={50} min={0} max={100} step={0.5} decimals={2} disabled={disabled} onChange={setSoft2} />
                    <ScrubPill label="Soft 3" value={soft3} defaultValue={50} min={0} max={100} step={0.5} decimals={2} disabled={disabled} onChange={setSoft3} />
                    <ScrubPill label="Soft 4" value={soft4} defaultValue={50} min={0} max={100} step={0.5} decimals={2} disabled={disabled} onChange={setSoft4} />
                    <ScrubPill label="Inside" value={softInside} defaultValue={50} min={0} max={100} step={0.5} decimals={2} disabled={disabled} onChange={setSoftInside} />
                    <ScrubPill label="Outside" value={softOutside} defaultValue={50} min={0} max={100} step={0.5} decimals={2} disabled={disabled} onChange={setSoftOutside} />
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
