import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Circle,
  Contrast as InvertIcon,
  Eye,
  EyeOff,
  PenTool,
  RotateCcw,
  Slash,
  Square,
  SunMedium,
} from 'lucide-react';
import {
  DEFAULT_COLOR_WHEEL,
  type ClipColorGrade,
  type ScopeMode,
  type VideoClip,
  type VideoMaskShape,
} from './types';
import { renderVideoScope } from './colorUtils';
import { ResolveColorWheel, ScrubPill } from './ResolveColorInspector';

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
  shuttleRate,
  scopeRedrawTick = 0,
  onPatchColor,
  onResetGrade,
  onPatchClip,
  onRecordHistory,
}) => {
  const [scopeMode, setScopeMode] = useState<ScopeMode>('vectorscope');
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

  const scopeCanvasRef = useRef<HTMLCanvasElement>(null);
  const disabled = !clip;

  const patchColor = useCallback(
    (patch: Partial<ClipColorGrade>, record = false) => {
      if (!clip) return;
      onPatchColor(clip.id, patch, record);
    },
    [clip, onPatchColor],
  );

  // Throttled live Scope drawing synced to Program Monitor & active color grade
  useEffect(() => {
    let rafId = 0;

    const draw = () => {
      const canvas = scopeCanvasRef.current;
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssW = scopeMode === 'vectorscope' ? 216 : 260;
      const cssH = scopeMode === 'vectorscope' ? 216 : 164;
      const targetW = Math.round(cssW * dpr);
      const targetH = Math.round(cssH * dpr);
      if (canvas.width !== targetW || canvas.height !== targetH) {
        canvas.width = targetW;
        canvas.height = targetH;
      }
      const src = clip?.kind === 'image' ? imageRef.current : videoRef.current;
      renderVideoScope(canvas, src, scopeMode, grade);
      if (shuttleRate !== 0) {
        rafId = requestAnimationFrame(draw);
      }
    };

    rafId = requestAnimationFrame(draw);
    const settle = window.setTimeout(draw, 140);
    return () => {
      cancelAnimationFrame(rafId);
      window.clearTimeout(settle);
    };
  }, [scopeMode, grade, clip, playhead, shuttleRate, scopeRedrawTick, videoRef, imageRef]);

  const activeMaskShape: VideoMaskShape = clip?.maskShape ?? 'none';
  const activeMaskFeather = clip?.maskFeather ?? 4.13;
  const activeMaskInvert = Boolean(clip?.maskInvert);

  // Resolve primary display mappings
  const contrastDisp = Number((grade.contrast / 100).toFixed(3));
  const pivotDisp = Number(((grade.pivot ?? 43.5) / 100).toFixed(3));
  const midDetailDisp = grade.midDetail ?? grade.clarity ?? 0;
  const colorBoostDisp = grade.colorBoost ?? grade.vibrance ?? 0;
  const satDisp = Number((grade.saturation / 2).toFixed(2));
  const hueDisp = Number((50 + ((grade.hue ?? 0) / 180) * 50).toFixed(2));
  const lumMixDisp = grade.lumMix ?? 100;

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

  return (
    <div className="r21-color-dock" data-testid="resolve-color-dock">
      {/* =================================================================
       * COLUMN 1 (~44%): PRIMARIES - COLOR WHEELS (4 horizontal wheels)
       * ================================================================= */}
      <section className="r21-cd-col r21-cd-primaries" data-testid="color-dock-primaries">
        <div className="r21-cd-head">
          <span className="r21-cd-title">Primaries - Color Wheels</span>
          <button
            type="button"
            className="r21-col-icon-btn"
            title="Reset All Primaries"
            aria-label="Reset All Primaries"
            disabled={disabled}
            onClick={() => {
              if (clip) onResetGrade(clip.id);
            }}
          >
            <RotateCcw size={11} />
          </button>
        </div>

        {/* Top Scrubbable Row */}
        <div className="r21-cd-top-bar">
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
        </div>

        {/* 4 Side-by-Side Color Wheels (Lift | Gamma | Gain | Offset) */}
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

        {/* Bottom Scrubbable Row */}
        <div className="r21-cd-bottom-bar">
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
        </div>
      </section>

      {/* =================================================================
       * COLUMN 2 (~32%): WINDOW (Power Window Shapes, Transform & Softness)
       * ================================================================= */}
      <section className="r21-cd-col r21-cd-window" data-testid="color-dock-window">
        <div className="r21-cd-head">
          <span className="r21-cd-title">Window</span>
          <button
            type="button"
            className="r21-col-icon-btn"
            title="Reset Window"
            aria-label="Reset Window"
            disabled={disabled}
            onClick={resetWindow}
          >
            <RotateCcw size={11} />
          </button>
        </div>

        {/* Shape Action Bar */}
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

        {/* Window Split: Left Layer Rows | Right Transform + Softness */}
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
                <ScrubPill
                  label="Size"
                  value={winSize}
                  defaultValue={50}
                  min={1}
                  max={100}
                  step={0.5}
                  decimals={2}
                  disabled={disabled}
                  onChange={setWinSize}
                />
                <ScrubPill
                  label="Aspect"
                  value={winAspect}
                  defaultValue={50}
                  min={1}
                  max={100}
                  step={0.5}
                  decimals={2}
                  disabled={disabled}
                  onChange={setWinAspect}
                />
                <ScrubPill
                  label="Pan"
                  value={winPan}
                  defaultValue={50}
                  min={0}
                  max={100}
                  step={0.5}
                  decimals={2}
                  disabled={disabled}
                  onChange={setWinPan}
                />
                <ScrubPill
                  label="Tilt"
                  value={winTilt}
                  defaultValue={50}
                  min={0}
                  max={100}
                  step={0.5}
                  decimals={2}
                  disabled={disabled}
                  onChange={setWinTilt}
                />
                <ScrubPill
                  label="Rotate"
                  value={winRotate}
                  defaultValue={0}
                  min={-180}
                  max={180}
                  step={0.5}
                  decimals={2}
                  disabled={disabled}
                  onChange={setWinRotate}
                />
                <ScrubPill
                  label="Opacity"
                  value={winOpacity}
                  defaultValue={100}
                  min={0}
                  max={100}
                  step={1}
                  decimals={2}
                  disabled={disabled}
                  onChange={setWinOpacity}
                />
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
                <ScrubPill
                  label="Soft 2"
                  value={soft2}
                  defaultValue={50}
                  min={0}
                  max={100}
                  step={0.5}
                  decimals={2}
                  disabled={disabled}
                  onChange={setSoft2}
                />
                <ScrubPill
                  label="Soft 3"
                  value={soft3}
                  defaultValue={50}
                  min={0}
                  max={100}
                  step={0.5}
                  decimals={2}
                  disabled={disabled}
                  onChange={setSoft3}
                />
                <ScrubPill
                  label="Soft 4"
                  value={soft4}
                  defaultValue={50}
                  min={0}
                  max={100}
                  step={0.5}
                  decimals={2}
                  disabled={disabled}
                  onChange={setSoft4}
                />
                <ScrubPill
                  label="Inside"
                  value={softInside}
                  defaultValue={50}
                  min={0}
                  max={100}
                  step={0.5}
                  decimals={2}
                  disabled={disabled}
                  onChange={setSoftInside}
                />
                <ScrubPill
                  label="Outside"
                  value={softOutside}
                  defaultValue={50}
                  min={0}
                  max={100}
                  step={0.5}
                  decimals={2}
                  disabled={disabled}
                  onChange={setSoftOutside}
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* =================================================================
       * COLUMN 3 (~24%): SCOPES (Live High-DPI Vectorscope / Waveform / Parade / Histogram)
       * ================================================================= */}
      <section className="r21-cd-col r21-cd-scopes" data-testid="color-dock-scopes">
        <div className="r21-cd-head">
          <span className="r21-cd-title">Scopes</span>
          <select
            id="color-dock-scope-select"
            aria-label="Color Dock Scope Type"
            className="r21-scope-select"
            value={scopeMode}
            onChange={(e) => setScopeMode(e.target.value as ScopeMode)}
          >
            <option value="vectorscope">Vectorscope</option>
            <option value="waveform">Waveform</option>
            <option value="parade">Parade</option>
            <option value="histogram">Histogram</option>
          </select>
        </div>

        <div className="r21-cd-scope-stage">
          <canvas
            ref={scopeCanvasRef}
            id="color-dock-vectorscope-canvas"
            data-testid="color-dock-vectorscope"
            className={`r21-cd-scope-canvas ${scopeMode === 'vectorscope' ? 'is-square' : 'is-wide'}`}
          />
        </div>
      </section>
    </div>
  );
};
