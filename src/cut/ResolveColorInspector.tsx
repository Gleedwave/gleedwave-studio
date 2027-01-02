import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ChevronDown,
  ChevronRight,
  Pipette,
  Plus,
  Minus,
  Contrast as InvertIcon,
  RotateCcw,
} from 'lucide-react';
import {
  DEFAULT_COLOR_GRADE,
  DEFAULT_COLOR_WHEEL,
  DEFAULT_HSL_QUALIFIER,
  DEFAULT_MATTE_FINESSE,
  type ClipColorGrade,
  type ColorWheelValue,
  type HslQualifierState,
  type MatteFinesseState,
  type ScopeMode,
  type VideoClip,
} from './types';
import { renderVideoScope } from './colorUtils';

export interface ResolveColorInspectorProps {
  clip: VideoClip | null;
  grade: ClipColorGrade;
  videoRef: React.RefObject<HTMLVideoElement | null>;
  imageRef: React.RefObject<HTMLImageElement | null>;
  playhead: number;
  shuttleRate: number;
  scopeRedrawTick?: number;
  onPatchColor: (clipId: string, patch: Partial<ClipColorGrade>, recordHistory?: boolean) => void;
  onResetGrade: (clipId: string) => void;
  onPatchQualifier: (
    clipId: string,
    patch: Partial<HslQualifierState>,
    recordHistory?: boolean,
  ) => void;
  onRecordHistory?: () => void;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

/* --------------------------------------------------------------------------
 * Scrubbable Numeric Pill (DaVinci Resolve style horizontal drag + double-click reset)
 * -------------------------------------------------------------------------- */
export interface ScrubPillProps {
  id?: string;
  label: string;
  value: number;
  defaultValue: number;
  min: number;
  max: number;
  step?: number;
  decimals?: number;
  disabled?: boolean;
  onStartEdit?: () => void;
  onChange: (next: number) => void;
}

export const ScrubPill: React.FC<ScrubPillProps> = ({
  id,
  label,
  value,
  defaultValue,
  min,
  max,
  step = 0.01,
  decimals = 2,
  disabled,
  onStartEdit,
  onChange,
}) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const dragCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      dragCleanupRef.current?.();
    };
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || editing || e.button !== 0) return;
    e.preventDefault();
    const startX = e.clientX;
    const startVal = value;
    let recorded = false;
    const span = max - min;
    const sensitivity = span / 180;

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      if (!recorded && Math.abs(dx) > 1) {
        recorded = true;
        onStartEdit?.();
      }
      if (recorded) {
        const raw = startVal + dx * sensitivity;
        const snapped = Math.round(raw / step) * step;
        onChange(clamp(Number(snapped.toFixed(4)), min, max));
      }
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', cleanup);
      window.removeEventListener('pointercancel', cleanup);
      dragCleanupRef.current = null;
    };

    dragCleanupRef.current?.();
    dragCleanupRef.current = cleanup;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', cleanup);
    window.addEventListener('pointercancel', cleanup);
  };

  const commitDraft = () => {
    setEditing(false);
    const parsed = Number(draft);
    if (!Number.isNaN(parsed)) {
      onStartEdit?.();
      onChange(clamp(parsed, min, max));
    }
  };

  return (
    <div className={`r21-col-pill ${disabled ? 'disabled' : ''}`} data-testid={id}>
      <span className="r21-col-pill-label" title={label}>
        {label}
      </span>
      {editing ? (
        <input
          type="number"
          className="r21-col-pill-input"
          autoFocus
          value={draft}
          step={step}
          min={min}
          max={max}
          onChange={(e) => setDraft(e.target.value)}
          onBlur={commitDraft}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commitDraft();
            if (e.key === 'Escape') setEditing(false);
          }}
        />
      ) : (
        <div
          id={id}
          role="slider"
          tabIndex={disabled ? -1 : 0}
          aria-label={label}
          aria-valuemin={min}
          aria-valuemax={max}
          aria-valuenow={Number(value.toFixed(decimals))}
          className="r21-col-pill-val"
          title={`Drag horizontally to adjust ${label} · Double-click to reset`}
          onPointerDown={handlePointerDown}
          onDoubleClick={() => {
            if (disabled) return;
            onStartEdit?.();
            onChange(defaultValue);
          }}
          onClick={(e) => {
            if (disabled) return;
            if (e.altKey) {
              onStartEdit?.();
              onChange(defaultValue);
            }
          }}
          onContextMenu={(e) => {
            if (disabled) return;
            e.preventDefault();
            setDraft(value.toFixed(decimals));
            setEditing(true);
          }}
          onKeyDown={(e) => {
            if (disabled) return;
            if (e.key === 'ArrowRight' || e.key === 'ArrowUp') {
              e.preventDefault();
              onStartEdit?.();
              onChange(clamp(value + step * 2, min, max));
            } else if (e.key === 'ArrowLeft' || e.key === 'ArrowDown') {
              e.preventDefault();
              onStartEdit?.();
              onChange(clamp(value - step * 2, min, max));
            } else if (e.key === 'Enter') {
              setDraft(value.toFixed(decimals));
              setEditing(true);
            }
          }}
        >
          {value.toFixed(decimals)}
        </div>
      )}
    </div>
  );
};

/* --------------------------------------------------------------------------
 * DaVinci Resolve 2x2 Circular RGB Color Wheel with Window-Level Cleanup
 * -------------------------------------------------------------------------- */
export interface ResolveWheelProps {
  id: string;
  label: 'Lift' | 'Gamma' | 'Gain' | 'Offset';
  value: ColorWheelValue;
  disabled?: boolean;
  onStartEdit?: () => void;
  onChange: (next: ColorWheelValue) => void;
}

export const ResolveColorWheel: React.FC<ResolveWheelProps> = ({
  id,
  label,
  value,
  disabled,
  onStartEdit,
  onChange,
}) => {
  const wheelRef = useRef<HTMLDivElement>(null);
  const cleanupRef = useRef<(() => void) | null>(null);
  const dialCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      cleanupRef.current?.();
      dialCleanupRef.current?.();
    };
  }, []);

  // Map RGB vector (-1..1) -> puck (x, y) on unit disk
  const puckX = clamp((value.r - value.b) * 0.72, -1, 1);
  const puckY = clamp((value.g - (value.r + value.b) * 0.5) * -0.78, -1, 1);

  const updateFromClientPos = useCallback(
    (clientX: number, clientY: number) => {
      const el = wheelRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const radius = Math.max(1, rect.width / 2 - 5);
      let dx = (clientX - (rect.left + rect.width / 2)) / radius;
      let dy = (clientY - (rect.top + rect.height / 2)) / radius;
      const dist = Math.hypot(dx, dy);
      if (dist > 1) {
        dx /= dist;
        dy /= dist;
      }
      const r = clamp(Number((dx * 0.65 - dy * 0.25).toFixed(3)), -1, 1);
      const g = clamp(Number((-dy * 0.62).toFixed(3)), -1, 1);
      const b = clamp(Number((-dx * 0.65 - dy * 0.25).toFixed(3)), -1, 1);
      onChange({ ...value, r, g, b });
    },
    [onChange, value],
  );

  const handleWheelPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || e.button !== 0) return;
    e.preventDefault();
    onStartEdit?.();
    updateFromClientPos(e.clientX, e.clientY);

    const onMove = (ev: PointerEvent) => {
      updateFromClientPos(ev.clientX, ev.clientY);
    };
    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', cleanup);
      window.removeEventListener('pointercancel', cleanup);
      cleanupRef.current = null;
    };

    cleanupRef.current?.();
    cleanupRef.current = cleanup;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', cleanup);
    window.addEventListener('pointercancel', cleanup);
  };

  const handleDialPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || e.button !== 0) return;
    e.preventDefault();
    onStartEdit?.();
    const startX = e.clientX;
    const startYVal = value.y;

    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const nextY = clamp(Number((startYVal + dx / 90).toFixed(3)), -1, 1);
      onChange({ ...value, y: nextY });
    };
    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', cleanup);
      window.removeEventListener('pointercancel', cleanup);
      dialCleanupRef.current = null;
    };

    dialCleanupRef.current?.();
    dialCleanupRef.current = cleanup;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', cleanup);
    window.addEventListener('pointercancel', cleanup);
  };

  const resetWheel = () => {
    if (disabled) return;
    onStartEdit?.();
    onChange({ ...DEFAULT_COLOR_WHEEL });
  };

  const fmtVal = (channel: 'y' | 'r' | 'g' | 'b') => {
    const raw = value[channel];
    if (label === 'Gain') return (1 + raw).toFixed(2);
    if (label === 'Offset') return (25 + raw * 25).toFixed(2);
    return raw.toFixed(2);
  };

  const isOffset = label === 'Offset';
  const dialShiftPx = Math.round(value.y * 18);

  return (
    <div className="r21-wheel-cell" data-testid={id}>
      <div className="r21-wheel-head">
        <span className="r21-wheel-title">{label}</span>
        <button
          type="button"
          className="r21-wheel-reset"
          title={`Reset ${label}`}
          aria-label={`Reset ${label}`}
          disabled={disabled}
          onClick={resetWheel}
        >
          <RotateCcw size={10} />
        </button>
      </div>

      <div
        ref={wheelRef}
        id={id}
        role="application"
        aria-label={`${label} Color Wheel`}
        className={`r21-wheel-disc ${disabled ? 'disabled' : ''}`}
        title={`Drag to grade ${label} · Double-click to reset`}
        onPointerDown={handleWheelPointerDown}
        onDoubleClick={resetWheel}
      >
        <div className="r21-wheel-ring" />
        <div className="r21-wheel-inner">
          <div className="r21-wheel-axis-h" />
          <div className="r21-wheel-axis-v" />
          <div
            className="r21-wheel-puck"
            style={{
              left: `${50 + puckX * 42}%`,
              top: `${50 + puckY * 42}%`,
            }}
          />
        </div>
      </div>

      {/* Y / R / G / B Readouts */}
      <div className={`r21-wheel-readouts ${isOffset ? 'cols-3' : 'cols-4'}`}>
        {!isOffset && (
          <span className="r21-wheel-ch ch-y" title={`${label} Master Y`}>
            {fmtVal('y')}
          </span>
        )}
        <span className="r21-wheel-ch ch-r" title={`${label} Red`}>
          {fmtVal('r')}
        </span>
        <span className="r21-wheel-ch ch-g" title={`${label} Green`}>
          {fmtVal('g')}
        </span>
        <span className="r21-wheel-ch ch-b" title={`${label} Blue`}>
          {fmtVal('b')}
        </span>
      </div>

      {/* Master Luminance Horizontal Scrubber Dial */}
      <div
        className={`r21-wheel-dial ${disabled ? 'disabled' : ''}`}
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={`${label} Master Luminance`}
        aria-valuemin={-1}
        aria-valuemax={1}
        aria-valuenow={Number(value.y.toFixed(2))}
        title={`Drag left/right to adjust ${label} Master Luminance · Double-click to reset`}
        onPointerDown={handleDialPointerDown}
        onDoubleClick={() => {
          if (disabled) return;
          onStartEdit?.();
          onChange({ ...value, y: 0 });
        }}
      >
        <div
          className="r21-wheel-dial-ribs"
          style={{ backgroundPositionX: `${dialShiftPx}px` }}
        />
      </div>
    </div>
  );
};

/* --------------------------------------------------------------------------
 * Main DaVinci Resolve Color Inspector Component
 * -------------------------------------------------------------------------- */
export const ResolveColorInspector: React.FC<ResolveColorInspectorProps> = ({
  clip,
  grade,
  videoRef,
  imageRef,
  playhead,
  shuttleRate,
  scopeRedrawTick = 0,
  onPatchColor,
  onResetGrade,
  onPatchQualifier,
  onRecordHistory,
}) => {
  const [primariesOpen, setPrimariesOpen] = useState(true);
  const [qualifierOpen, setQualifierOpen] = useState(true);
  const [matteFinesseOpen, setMatteFinesseOpen] = useState(true);
  const [scopesOpen, setScopesOpen] = useState(true);
  const [scopeMode, setScopeMode] = useState<ScopeMode>('vectorscope');

  const scopeCanvasRef = useRef<HTMLCanvasElement>(null);

  const disabled = !clip;
  const qualifier: HslQualifierState = {
    ...DEFAULT_HSL_QUALIFIER,
    ...(clip?.hslQualifier ?? {}),
    matteFinesse: {
      ...DEFAULT_MATTE_FINESSE,
      ...(clip?.hslQualifier?.matteFinesse ?? {}),
    },
  };
  const finesse: MatteFinesseState = qualifier.matteFinesse ?? DEFAULT_MATTE_FINESSE;

  const patchColor = useCallback(
    (patch: Partial<ClipColorGrade>, record = false) => {
      if (!clip) return;
      onPatchColor(clip.id, patch, record);
    },
    [clip, onPatchColor],
  );

  const patchQual = useCallback(
    (patch: Partial<HslQualifierState>, record = false) => {
      if (!clip) return;
      onPatchQualifier(clip.id, { ...qualifier, ...patch }, record);
    },
    [clip, onPatchQualifier, qualifier],
  );

  const patchFinesse = useCallback(
    (patch: Partial<MatteFinesseState>, record = false) => {
      if (!clip) return;
      onPatchQualifier(
        clip.id,
        {
          ...qualifier,
          enabled: true,
          matteFinesse: { ...finesse, ...patch },
        },
        record,
      );
    },
    [clip, finesse, onPatchQualifier, qualifier],
  );

  // Throttled live Scope drawing from active Program Monitor video/image element
  useEffect(() => {
    if (!scopesOpen) return;
    let rafId = 0;

    const draw = () => {
      const canvas = scopeCanvasRef.current;
      if (!canvas) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const cssW = scopeMode === 'vectorscope' ? 228 : 268;
      const cssH = scopeMode === 'vectorscope' ? 228 : 132;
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
  }, [scopesOpen, scopeMode, grade, clip, playhead, shuttleRate, scopeRedrawTick, videoRef, imageRef]);

  // Hue range window percentage calculations (Hue 0..360 mapped to 0..100%)
  const hueCenterPct = clamp((qualifier.hueCenter / 360) * 100, 0, 100);
  const hueWidthPct = clamp((qualifier.hueWidth / 180) * 100, 4, 100);
  const hueLeftPct = clamp(hueCenterPct - hueWidthPct / 2, 0, 100 - hueWidthPct);

  const satLeftPct = clamp(qualifier.satMin, 0, 100);
  const satWidthPct = clamp(qualifier.satMax - qualifier.satMin, 2, 100 - satLeftPct);

  const lumLeftPct = clamp(qualifier.lumMin, 0, 100);
  const lumWidthPct = clamp(qualifier.lumMax - qualifier.lumMin, 2, 100 - lumLeftPct);

  // Resolve display mappings for primary controls
  const contrastDisp = Number((grade.contrast / 100).toFixed(3));
  const pivotDisp = Number(((grade.pivot ?? 43.5) / 100).toFixed(3));
  const midDetailDisp = grade.midDetail ?? grade.clarity ?? 0;
  const colorBoostDisp = grade.colorBoost ?? grade.vibrance ?? 0;
  const satDisp = Number((grade.saturation / 2).toFixed(2)); // 100% -> 50.00
  const hueDisp = Number((50 + ((grade.hue ?? 0) / 180) * 50).toFixed(2)); // 0 deg -> 50.00
  const lumMixDisp = grade.lumMix ?? 100;

  return (
    <div className="r21-color-insp" data-testid="resolve-color-inspector">
      {/* =================================================================
       * A. PRIMARIES - COLOR WHEELS
       * ================================================================= */}
      <section className="r21-col-section" data-testid="color-section-primaries">
        <div className="r21-col-sec-head">
          <button
            type="button"
            className="r21-col-sec-toggle"
            aria-expanded={primariesOpen}
            onClick={() => setPrimariesOpen((v) => !v)}
          >
            {primariesOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
            <span>Primaries - Color Wheels</span>
          </button>
          <button
            id="cut-desk-reset-wheels-btn"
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

        {primariesOpen && (
          <div className="r21-col-sec-body">
            {/* Top Numeric Row: Temp, Tint, Contrast, Pivot, Mid/Detail */}
            <div className="r21-col-pills-grid cols-3">
              <ScrubPill
                id="cut-desk-color-temperature"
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
                id="cut-desk-color-tint"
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
                id="cut-desk-color-contrast"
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
            </div>

            <div className="r21-col-pills-grid cols-2">
              <ScrubPill
                id="cut-desk-color-pivot"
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
                id="cut-desk-color-mid-detail"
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

            {/* 2x2 Color Wheels Grid: Lift / Gamma, Gain / Offset */}
            <div className="r21-wheels-2x2" data-testid="color-wheels-2x2">
              <ResolveColorWheel
                id="cut-desk-wheel-lift"
                label="Lift"
                value={grade.lift ?? DEFAULT_COLOR_WHEEL}
                disabled={disabled}
                onStartEdit={onRecordHistory}
                onChange={(next) => patchColor({ lift: next }, false)}
              />
              <ResolveColorWheel
                id="cut-desk-wheel-gamma"
                label="Gamma"
                value={grade.gamma ?? DEFAULT_COLOR_WHEEL}
                disabled={disabled}
                onStartEdit={onRecordHistory}
                onChange={(next) => patchColor({ gamma: next }, false)}
              />
              <ResolveColorWheel
                id="cut-desk-wheel-gain"
                label="Gain"
                value={grade.gain ?? DEFAULT_COLOR_WHEEL}
                disabled={disabled}
                onStartEdit={onRecordHistory}
                onChange={(next) => patchColor({ gain: next }, false)}
              />
              <ResolveColorWheel
                id="cut-desk-wheel-offset"
                label="Offset"
                value={grade.offset ?? DEFAULT_COLOR_WHEEL}
                disabled={disabled}
                onStartEdit={onRecordHistory}
                onChange={(next) => patchColor({ offset: next }, false)}
              />
            </div>

            {/* Bottom Adjustments (2 rows x 3 cols) */}
            <div className="r21-col-pills-grid cols-3">
              <ScrubPill
                id="cut-desk-color-boost"
                label="Col Boost"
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
                id="cut-desk-color-shadows"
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
                id="cut-desk-color-highlights"
                label="Highlts"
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
                id="cut-desk-color-saturation"
                label="Sat"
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
                id="cut-desk-color-hue"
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
                id="cut-desk-color-lum-mix"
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
          </div>
        )}
      </section>

      {/* =================================================================
       * B. QUALIFIER - HSL
       * ================================================================= */}
      <section className="r21-col-section" data-testid="color-section-qualifier">
        <div className="r21-col-sec-head">
          <button
            type="button"
            className="r21-col-sec-toggle"
            aria-expanded={qualifierOpen}
            onClick={() => setQualifierOpen((v) => !v)}
          >
            {qualifierOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
            <span>Qualifier - HSL</span>
          </button>

          <div className="r21-col-sec-tools">
            <button
              type="button"
              className={`r21-col-icon-btn ${qualifier.pickerMode === 'pick' && qualifier.enabled ? 'active' : ''}`}
              title="Qualifier Picker"
              aria-label="Qualifier Picker"
              disabled={disabled}
              onClick={() => patchQual({ enabled: true, pickerMode: 'pick' }, true)}
            >
              <Pipette size={11} />
            </button>
            <button
              type="button"
              className={`r21-col-icon-btn ${qualifier.pickerMode === 'add' ? 'active' : ''}`}
              title="Add to Qualifier Range"
              aria-label="Add to Qualifier Range"
              disabled={disabled}
              onClick={() => patchQual({ enabled: true, pickerMode: 'add' }, true)}
            >
              <Plus size={11} />
            </button>
            <button
              type="button"
              className={`r21-col-icon-btn ${qualifier.pickerMode === 'sub' ? 'active' : ''}`}
              title="Subtract from Qualifier Range"
              aria-label="Subtract from Qualifier Range"
              disabled={disabled}
              onClick={() => patchQual({ enabled: true, pickerMode: 'sub' }, true)}
            >
              <Minus size={11} />
            </button>
            <button
              type="button"
              className={`r21-col-icon-btn ${qualifier.invert ? 'active' : ''}`}
              title="Invert Qualifier Matte"
              aria-label="Invert Qualifier Matte"
              disabled={disabled}
              onClick={() => patchQual({ enabled: true, invert: !qualifier.invert }, true)}
            >
              <InvertIcon size={11} />
            </button>
            <button
              type="button"
              className="r21-col-icon-btn"
              title="Reset Qualifier - HSL"
              aria-label="Reset Qualifier"
              disabled={disabled}
              onClick={() =>
                patchQual(
                  { ...DEFAULT_HSL_QUALIFIER, matteFinesse: { ...DEFAULT_MATTE_FINESSE } },
                  true,
                )
              }
            >
              <RotateCcw size={11} />
            </button>
          </div>
        </div>

        {qualifierOpen && (
          <div className="r21-col-sec-body">
            {/* 1) Hue Rainbow Bar */}
            <div className="r21-qual-channel" data-testid="qualifier-hue">
              <div className="r21-qual-ch-head">
                <button
                  type="button"
                  className={`r21-enable-dot ${qualifier.hueEnabled !== false ? 'on' : ''}`}
                  aria-label="Toggle Hue Qualifier"
                  disabled={disabled}
                  onClick={() =>
                    patchQual({ enabled: true, hueEnabled: qualifier.hueEnabled === false }, true)
                  }
                />
                <span className="r21-qual-ch-title">Hue</span>
                <button
                  type="button"
                  className="r21-col-icon-btn"
                  title="Reset Hue"
                  disabled={disabled}
                  onClick={() =>
                    patchQual({ hueCenter: 180, hueWidth: 100, softness: 0, hueSym: 50 }, true)
                  }
                >
                  <RotateCcw size={10} />
                </button>
              </div>
              <div className="r21-qual-bar r21-qual-bar-hue">
                <div
                  className="r21-qual-window"
                  style={{ left: `${hueLeftPct}%`, width: `${hueWidthPct}%` }}
                />
                <input
                  type="range"
                  aria-label="Qualifier Hue Center"
                  className="r21-qual-range-overlay"
                  min={0}
                  max={360}
                  step={1}
                  disabled={disabled}
                  value={qualifier.hueCenter}
                  onPointerDown={() => onRecordHistory?.()}
                  onChange={(e) =>
                    patchQual({ enabled: true, hueCenter: Number(e.target.value) }, false)
                  }
                />
              </div>
              <div className="r21-qual-readouts cols-4">
                <ScrubPill
                  label="Center"
                  value={Number(((qualifier.hueCenter / 360) * 100).toFixed(1))}
                  defaultValue={50}
                  min={0}
                  max={100}
                  step={0.5}
                  decimals={1}
                  disabled={disabled}
                  onStartEdit={onRecordHistory}
                  onChange={(v) => patchQual({ enabled: true, hueCenter: (v / 100) * 360 }, false)}
                />
                <ScrubPill
                  label="Width"
                  value={qualifier.hueWidth}
                  defaultValue={100}
                  min={10}
                  max={180}
                  step={1}
                  decimals={1}
                  disabled={disabled}
                  onStartEdit={onRecordHistory}
                  onChange={(v) => patchQual({ enabled: true, hueWidth: v }, false)}
                />
                <ScrubPill
                  label="Soft"
                  value={qualifier.softness}
                  defaultValue={0}
                  min={0}
                  max={100}
                  step={0.5}
                  decimals={1}
                  disabled={disabled}
                  onStartEdit={onRecordHistory}
                  onChange={(v) => patchQual({ enabled: true, softness: v }, false)}
                />
                <ScrubPill
                  label="Sym"
                  value={qualifier.hueSym ?? 50}
                  defaultValue={50}
                  min={0}
                  max={100}
                  step={0.5}
                  decimals={1}
                  disabled={disabled}
                  onStartEdit={onRecordHistory}
                  onChange={(v) => patchQual({ enabled: true, hueSym: v }, false)}
                />
              </div>
            </div>

            {/* 2) Saturation Green-Tinted Bar */}
            <div className="r21-qual-channel" data-testid="qualifier-saturation">
              <div className="r21-qual-ch-head">
                <button
                  type="button"
                  className={`r21-enable-dot ${qualifier.satEnabled !== false ? 'on' : ''}`}
                  aria-label="Toggle Saturation Qualifier"
                  disabled={disabled}
                  onClick={() =>
                    patchQual({ enabled: true, satEnabled: qualifier.satEnabled === false }, true)
                  }
                />
                <span className="r21-qual-ch-title">Saturation</span>
                <button
                  type="button"
                  className="r21-col-icon-btn"
                  title="Reset Saturation"
                  disabled={disabled}
                  onClick={() =>
                    patchQual({ satMin: 0, satMax: 100, satLowSoft: 0, satHighSoft: 0 }, true)
                  }
                >
                  <RotateCcw size={10} />
                </button>
              </div>
              <div className="r21-qual-bar r21-qual-bar-sat">
                <div
                  className="r21-qual-window"
                  style={{ left: `${satLeftPct}%`, width: `${satWidthPct}%` }}
                />
                <input
                  type="range"
                  aria-label="Qualifier Saturation Low"
                  className="r21-qual-range-overlay"
                  min={0}
                  max={100}
                  step={1}
                  disabled={disabled}
                  value={qualifier.satMin}
                  onPointerDown={() => onRecordHistory?.()}
                  onChange={(e) =>
                    patchQual(
                      {
                        enabled: true,
                        satMin: Math.min(Number(e.target.value), qualifier.satMax - 1),
                      },
                      false,
                    )
                  }
                />
              </div>
              <div className="r21-qual-readouts cols-4">
                <ScrubPill
                  label="Low"
                  value={qualifier.satMin}
                  defaultValue={0}
                  min={0}
                  max={100}
                  step={0.5}
                  decimals={1}
                  disabled={disabled}
                  onStartEdit={onRecordHistory}
                  onChange={(v) =>
                    patchQual({ enabled: true, satMin: Math.min(v, qualifier.satMax) }, false)
                  }
                />
                <ScrubPill
                  label="High"
                  value={qualifier.satMax}
                  defaultValue={100}
                  min={0}
                  max={100}
                  step={0.5}
                  decimals={1}
                  disabled={disabled}
                  onStartEdit={onRecordHistory}
                  onChange={(v) =>
                    patchQual({ enabled: true, satMax: Math.max(v, qualifier.satMin) }, false)
                  }
                />
                <ScrubPill
                  label="L. Soft"
                  value={qualifier.satLowSoft ?? 0}
                  defaultValue={0}
                  min={0}
                  max={100}
                  step={0.5}
                  decimals={1}
                  disabled={disabled}
                  onStartEdit={onRecordHistory}
                  onChange={(v) => patchQual({ enabled: true, satLowSoft: v }, false)}
                />
                <ScrubPill
                  label="H. Soft"
                  value={qualifier.satHighSoft ?? 0}
                  defaultValue={0}
                  min={0}
                  max={100}
                  step={0.5}
                  decimals={1}
                  disabled={disabled}
                  onStartEdit={onRecordHistory}
                  onChange={(v) => patchQual({ enabled: true, satHighSoft: v }, false)}
                />
              </div>
            </div>

            {/* 3) Luminance Grayscale Bar */}
            <div className="r21-qual-channel" data-testid="qualifier-luminance">
              <div className="r21-qual-ch-head">
                <button
                  type="button"
                  className={`r21-enable-dot ${qualifier.lumEnabled !== false ? 'on' : ''}`}
                  aria-label="Toggle Luminance Qualifier"
                  disabled={disabled}
                  onClick={() =>
                    patchQual({ enabled: true, lumEnabled: qualifier.lumEnabled === false }, true)
                  }
                />
                <span className="r21-qual-ch-title">Luminance</span>
                <button
                  type="button"
                  className="r21-col-icon-btn"
                  title="Reset Luminance"
                  disabled={disabled}
                  onClick={() =>
                    patchQual({ lumMin: 0, lumMax: 100, lumLowSoft: 0, lumHighSoft: 0 }, true)
                  }
                >
                  <RotateCcw size={10} />
                </button>
              </div>
              <div className="r21-qual-bar r21-qual-bar-lum">
                <div
                  className="r21-qual-window"
                  style={{ left: `${lumLeftPct}%`, width: `${lumWidthPct}%` }}
                />
                <input
                  type="range"
                  aria-label="Qualifier Luminance Low"
                  className="r21-qual-range-overlay"
                  min={0}
                  max={100}
                  step={1}
                  disabled={disabled}
                  value={qualifier.lumMin}
                  onPointerDown={() => onRecordHistory?.()}
                  onChange={(e) =>
                    patchQual(
                      {
                        enabled: true,
                        lumMin: Math.min(Number(e.target.value), qualifier.lumMax - 1),
                      },
                      false,
                    )
                  }
                />
              </div>
              <div className="r21-qual-readouts cols-4">
                <ScrubPill
                  label="Low"
                  value={qualifier.lumMin}
                  defaultValue={0}
                  min={0}
                  max={100}
                  step={0.5}
                  decimals={1}
                  disabled={disabled}
                  onStartEdit={onRecordHistory}
                  onChange={(v) =>
                    patchQual({ enabled: true, lumMin: Math.min(v, qualifier.lumMax) }, false)
                  }
                />
                <ScrubPill
                  label="High"
                  value={qualifier.lumMax}
                  defaultValue={100}
                  min={0}
                  max={100}
                  step={0.5}
                  decimals={1}
                  disabled={disabled}
                  onStartEdit={onRecordHistory}
                  onChange={(v) =>
                    patchQual({ enabled: true, lumMax: Math.max(v, qualifier.lumMin) }, false)
                  }
                />
                <ScrubPill
                  label="L. Soft"
                  value={qualifier.lumLowSoft ?? 0}
                  defaultValue={0}
                  min={0}
                  max={100}
                  step={0.5}
                  decimals={1}
                  disabled={disabled}
                  onStartEdit={onRecordHistory}
                  onChange={(v) => patchQual({ enabled: true, lumLowSoft: v }, false)}
                />
                <ScrubPill
                  label="H. Soft"
                  value={qualifier.lumHighSoft ?? 0}
                  defaultValue={0}
                  min={0}
                  max={100}
                  step={0.5}
                  decimals={1}
                  disabled={disabled}
                  onStartEdit={onRecordHistory}
                  onChange={(v) => patchQual({ enabled: true, lumHighSoft: v }, false)}
                />
              </div>
            </div>

            {/* Sub-collapsible Matte Finesse (2-column grid) */}
            <div className="r21-matte-finesse" data-testid="qualifier-matte-finesse">
              <button
                type="button"
                className="r21-matte-head"
                aria-expanded={matteFinesseOpen}
                onClick={() => setMatteFinesseOpen((v) => !v)}
              >
                {matteFinesseOpen ? <ChevronDown size={11} /> : <ChevronRight size={11} />}
                <span>Matte Finesse</span>
              </button>

              {matteFinesseOpen && (
                <div className="r21-matte-grid">
                  {/* Left Column */}
                  <div className="r21-matte-col">
                    <ScrubPill
                      label="Pre-Filter"
                      value={finesse.preFilter}
                      defaultValue={0}
                      min={0}
                      max={100}
                      step={0.5}
                      decimals={1}
                      disabled={disabled}
                      onStartEdit={onRecordHistory}
                      onChange={(v) => patchFinesse({ preFilter: v }, false)}
                    />
                    <ScrubPill
                      label="Clean Black"
                      value={finesse.cleanBlack}
                      defaultValue={0}
                      min={0}
                      max={100}
                      step={0.5}
                      decimals={1}
                      disabled={disabled}
                      onStartEdit={onRecordHistory}
                      onChange={(v) => patchFinesse({ cleanBlack: v }, false)}
                    />
                    <ScrubPill
                      label="Clean White"
                      value={finesse.cleanWhite}
                      defaultValue={0}
                      min={0}
                      max={100}
                      step={0.5}
                      decimals={1}
                      disabled={disabled}
                      onStartEdit={onRecordHistory}
                      onChange={(v) => patchFinesse({ cleanWhite: v }, false)}
                    />
                    <ScrubPill
                      label="Blur Radius"
                      value={finesse.blurRadius}
                      defaultValue={0}
                      min={0}
                      max={100}
                      step={0.5}
                      decimals={1}
                      disabled={disabled}
                      onStartEdit={onRecordHistory}
                      onChange={(v) => patchFinesse({ blurRadius: v }, false)}
                    />
                    <div className="r21-matte-select-wrap">
                      <span className="r21-col-pill-label">Morph Op</span>
                      <select
                        aria-label="Morph Operation"
                        className="r21-select r21-matte-select"
                        disabled={disabled}
                        value={finesse.morphOp}
                        onChange={(e) =>
                          patchFinesse(
                            { morphOp: e.target.value as MatteFinesseState['morphOp'] },
                            true,
                          )
                        }
                      >
                        <option value="shrink">Shrink</option>
                        <option value="grow">Grow</option>
                        <option value="none">None</option>
                      </select>
                    </div>
                    <ScrubPill
                      label="Morph Rad"
                      value={finesse.morphRadius}
                      defaultValue={0}
                      min={0}
                      max={100}
                      step={0.5}
                      decimals={1}
                      disabled={disabled}
                      onStartEdit={onRecordHistory}
                      onChange={(v) => patchFinesse({ morphRadius: v }, false)}
                    />
                    <ScrubPill
                      label="Denoise"
                      value={finesse.denoise}
                      defaultValue={0}
                      min={0}
                      max={100}
                      step={0.5}
                      decimals={1}
                      disabled={disabled}
                      onStartEdit={onRecordHistory}
                      onChange={(v) => patchFinesse({ denoise: v }, false)}
                    />
                    <ScrubPill
                      label="Post-Filter"
                      value={finesse.postFilter}
                      defaultValue={0}
                      min={0}
                      max={100}
                      step={0.5}
                      decimals={1}
                      disabled={disabled}
                      onStartEdit={onRecordHistory}
                      onChange={(v) => patchFinesse({ postFilter: v }, false)}
                    />
                  </div>

                  {/* Right Column */}
                  <div className="r21-matte-col">
                    <ScrubPill
                      label="Black Clip"
                      value={finesse.blackClip}
                      defaultValue={0}
                      min={0}
                      max={100}
                      step={0.5}
                      decimals={1}
                      disabled={disabled}
                      onStartEdit={onRecordHistory}
                      onChange={(v) => patchFinesse({ blackClip: v }, false)}
                    />
                    <ScrubPill
                      label="White Clip"
                      value={finesse.whiteClip}
                      defaultValue={100}
                      min={0}
                      max={100}
                      step={0.5}
                      decimals={1}
                      disabled={disabled}
                      onStartEdit={onRecordHistory}
                      onChange={(v) => patchFinesse({ whiteClip: v }, false)}
                    />
                    <ScrubPill
                      label="In/Out Ratio"
                      value={finesse.inOutRatio}
                      defaultValue={0}
                      min={-100}
                      max={100}
                      step={0.5}
                      decimals={1}
                      disabled={disabled}
                      onStartEdit={onRecordHistory}
                      onChange={(v) => patchFinesse({ inOutRatio: v }, false)}
                    />
                    <ScrubPill
                      label="Shadow"
                      value={finesse.shadow}
                      defaultValue={100}
                      min={0}
                      max={100}
                      step={0.5}
                      decimals={1}
                      disabled={disabled}
                      onStartEdit={onRecordHistory}
                      onChange={(v) => patchFinesse({ shadow: v }, false)}
                    />
                    <ScrubPill
                      label="Midtone"
                      value={finesse.midtone}
                      defaultValue={100}
                      min={0}
                      max={100}
                      step={0.5}
                      decimals={1}
                      disabled={disabled}
                      onStartEdit={onRecordHistory}
                      onChange={(v) => patchFinesse({ midtone: v }, false)}
                    />
                    <ScrubPill
                      label="Highlight"
                      value={finesse.highlight}
                      defaultValue={100}
                      min={0}
                      max={100}
                      step={0.5}
                      decimals={1}
                      disabled={disabled}
                      onStartEdit={onRecordHistory}
                      onChange={(v) => patchFinesse({ highlight: v }, false)}
                    />
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* =================================================================
       * C. SCOPES (Live High-DPI Vectorscope / Waveform / Parade / Histogram)
       * ================================================================= */}
      <section className="r21-col-section" data-testid="color-section-scopes">
        <div className="r21-col-sec-head">
          <button
            type="button"
            className="r21-col-sec-toggle"
            aria-expanded={scopesOpen}
            onClick={() => setScopesOpen((v) => !v)}
          >
            {scopesOpen ? <ChevronDown size={12} /> : <ChevronRight size={12} />}
            <span>Scopes</span>
          </button>

          <select
            id="cut-desk-scope-select"
            aria-label="Scope Type"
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

        {scopesOpen && (
          <div className="r21-scope-stage">
            <canvas
              ref={scopeCanvasRef}
              id="cut-desk-resolve-scope-canvas"
              data-testid="resolve-vectorscope-canvas"
              className={`r21-scope-canvas ${scopeMode === 'vectorscope' ? 'is-square' : 'is-wide'}`}
            />
          </div>
        )}
      </section>
    </div>
  );
};

export { DEFAULT_COLOR_GRADE };
