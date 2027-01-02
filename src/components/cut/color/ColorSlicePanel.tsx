import React, { useEffect, useMemo, useRef } from 'react';
import { Contrast, Droplet, Grid3x3, RotateCcw } from 'lucide-react';
import {
  DEFAULT_COLOR_SLICE,
  DEFAULT_COLOR_SLICE_VECTOR,
  type ColorSliceState,
  type ColorSliceVector,
  type ColorSliceVectorId,
} from '../../../cut/types';
import {
  COLOR_SLICE_META,
  COLOR_SLICE_ORDER,
} from '../../../lib/cut/colorPipeline';
import { ScrubPill } from '../../../cut/ResolveColorInspector';

export interface ColorSlicePanelProps {
  colorSlice: ColorSliceState;
  disabled?: boolean;
  onStartEdit?: () => void;
  onChange: (next: ColorSliceState) => void;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

interface VerticalSliceFaderProps {
  label: string;
  value: number;
  defaultValue: number;
  min: number;
  max: number;
  colorHex: string;
  kind: 'density' | 'saturation';
  disabled?: boolean;
  onStartEdit?: () => void;
  onChange: (next: number) => void;
}

const VerticalSliceFader: React.FC<VerticalSliceFaderProps> = ({
  label,
  value,
  defaultValue,
  min,
  max,
  colorHex,
  kind,
  disabled,
  onStartEdit,
  onChange,
}) => {
  const trackRef = useRef<HTMLDivElement>(null);
  const cleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      cleanupRef.current?.();
    };
  }, []);

  const updateFromY = (clientY: number) => {
    const el = trackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const norm = clamp(1 - (clientY - rect.top) / Math.max(1, rect.height), 0, 1);
    const val = min + norm * (max - min);
    onChange(clamp(Number(val.toFixed(2)), min, max));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || e.button !== 0) return;
    e.preventDefault();
    onStartEdit?.();
    updateFromY(e.clientY);

    const onMove = (ev: PointerEvent) => updateFromY(ev.clientY);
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

  const normPct = clamp(((value - min) / (max - min)) * 100, 0, 100);
  const grad =
    kind === 'density'
      ? `linear-gradient(to top, #f4f4f5 0%, ${colorHex} 100%)`
      : `linear-gradient(to top, #52525b 0%, ${colorHex} 100%)`;

  return (
    <div className="r21-cs-fader-col">
      <div className="r21-cs-fader-ico" title={label}>
        {kind === 'density' ? <Grid3x3 size={10} /> : <Droplet size={10} />}
      </div>
      <div
        ref={trackRef}
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={label}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={Number(value.toFixed(2))}
        className={`r21-cs-fader-track ${disabled ? 'disabled' : ''}`}
        title={`Drag vertically to adjust ${label} · Double-click to reset`}
        onPointerDown={handlePointerDown}
        onDoubleClick={() => {
          if (disabled) return;
          onStartEdit?.();
          onChange(defaultValue);
        }}
      >
        <div
          className="r21-cs-fader-fill"
          style={{ height: `${normPct}%`, background: grad }}
        />
        <div
          className="r21-cs-fader-thumb"
          style={{ bottom: `calc(${normPct}% - 3px)` }}
        />
      </div>
      <span className="r21-cs-fader-val">{value.toFixed(2)}</span>
    </div>
  );
};

export const ColorSlicePanel: React.FC<ColorSlicePanelProps> = ({
  colorSlice,
  disabled,
  onStartEdit,
  onChange,
}) => {
  const safe: ColorSliceState = useMemo(
    () => ({
      ...DEFAULT_COLOR_SLICE,
      ...colorSlice,
      slices: {
        red: { ...DEFAULT_COLOR_SLICE_VECTOR, ...(colorSlice?.slices?.red ?? {}) },
        skin: { ...DEFAULT_COLOR_SLICE_VECTOR, ...(colorSlice?.slices?.skin ?? {}) },
        yellow: { ...DEFAULT_COLOR_SLICE_VECTOR, ...(colorSlice?.slices?.yellow ?? {}) },
        green: { ...DEFAULT_COLOR_SLICE_VECTOR, ...(colorSlice?.slices?.green ?? {}) },
        cyan: { ...DEFAULT_COLOR_SLICE_VECTOR, ...(colorSlice?.slices?.cyan ?? {}) },
        blue: { ...DEFAULT_COLOR_SLICE_VECTOR, ...(colorSlice?.slices?.blue ?? {}) },
        magenta: { ...DEFAULT_COLOR_SLICE_VECTOR, ...(colorSlice?.slices?.magenta ?? {}) },
      },
    }),
    [colorSlice],
  );

  const patchGlobal = (patch: Partial<ColorSliceState>) => {
    onChange({ ...safe, ...patch });
  };

  const patchSlice = (id: ColorSliceVectorId, patch: Partial<ColorSliceVector>) => {
    onChange({
      ...safe,
      slices: {
        ...safe.slices,
        [id]: { ...safe.slices[id], ...patch },
      },
    });
  };

  return (
    <div className="r21-colorslice-panel" data-testid="colorslice-panel">
      {/* Top Global Scrubbable Row (Picture 5) */}
      <div className="r21-cs-top-bar">
        <ScrubPill
          id="cs-global-density"
          label="Density"
          value={safe.density}
          defaultValue={0}
          min={-1}
          max={1}
          step={0.01}
          decimals={2}
          disabled={disabled}
          onStartEdit={onStartEdit}
          onChange={(v) => patchGlobal({ density: v })}
        />
        <ScrubPill
          id="cs-global-dendepth"
          label="Den.Depth"
          value={safe.denDepth}
          defaultValue={0}
          min={-1}
          max={1}
          step={0.01}
          decimals={2}
          disabled={disabled}
          onStartEdit={onStartEdit}
          onChange={(v) => patchGlobal({ denDepth: v })}
        />
        <ScrubPill
          id="cs-global-saturation"
          label="Saturation"
          value={safe.saturation}
          defaultValue={1}
          min={0}
          max={2}
          step={0.01}
          decimals={2}
          disabled={disabled}
          onStartEdit={onStartEdit}
          onChange={(v) => patchGlobal({ saturation: v })}
        />
        <ScrubPill
          id="cs-global-satbalance"
          label="Sat.Balance"
          value={safe.satBalance}
          defaultValue={0}
          min={-1}
          max={1}
          step={0.01}
          decimals={2}
          disabled={disabled}
          onStartEdit={onStartEdit}
          onChange={(v) => patchGlobal({ satBalance: v })}
        />
        <ScrubPill
          id="cs-global-satdepth"
          label="Sat.Depth"
          value={safe.satDepth}
          defaultValue={0}
          min={-1}
          max={1}
          step={0.01}
          decimals={2}
          disabled={disabled}
          onStartEdit={onStartEdit}
          onChange={(v) => patchGlobal({ satDepth: v })}
        />
        <ScrubPill
          id="cs-global-hue"
          label="Hue"
          value={safe.hue}
          defaultValue={0}
          min={-1}
          max={1}
          step={0.01}
          decimals={2}
          disabled={disabled}
          onStartEdit={onStartEdit}
          onChange={(v) => patchGlobal({ hue: v })}
        />
      </div>

      {/* 7 Side-by-Side Color Slice Columns */}
      <div className="r21-cs-columns" data-testid="colorslice-columns">
        {COLOR_SLICE_ORDER.map((id) => {
          const meta = COLOR_SLICE_META[id];
          const vec = safe.slices[id];
          const wedgeAngle = meta.hueDeg + vec.center * 45;
          return (
            <div
              key={id}
              data-testid={`colorslice-col-${id}`}
              className={`r21-cs-col ${vec.enabled ? '' : 'is-disabled'}`}
            >
              {/* Column Header: Enable Toggle | Slice Name | Reset */}
              <div className="r21-cs-col-head">
                <button
                  type="button"
                  className={`r21-cs-toggle-btn ${vec.enabled ? 'active' : ''}`}
                  title={vec.enabled ? `Bypass ${meta.label}` : `Enable ${meta.label}`}
                  disabled={disabled}
                  onClick={() => {
                    onStartEdit?.();
                    patchSlice(id, { enabled: !vec.enabled });
                  }}
                >
                  <Contrast size={10} />
                </button>
                <span className="r21-cs-col-title">{meta.label}</span>
                <button
                  type="button"
                  className="r21-wheel-reset"
                  title={`Reset ${meta.label} Slice`}
                  aria-label={`Reset ${meta.label} Slice`}
                  disabled={disabled}
                  onClick={() => {
                    onStartEdit?.();
                    patchSlice(id, { ...DEFAULT_COLOR_SLICE_VECTOR });
                  }}
                >
                  <RotateCcw size={9} />
                </button>
              </div>

              {/* Mini Circular Color Slice Preview Wheel */}
              <div className="r21-cs-mini-wheel" title={`${meta.label} Hue Sector`}>
                <div
                  className="r21-cs-mini-wedge"
                  style={{
                    transform: `rotate(${wedgeAngle - 90}deg)`,
                  }}
                />
              </div>

              {/* Center Slider */}
              <div className="r21-cs-slider-block">
                <div className="r21-cs-slider-meta">
                  <span>Center</span>
                  <span className="r21-mono">{vec.center.toFixed(3)}</span>
                </div>
                <input
                  type="range"
                  className="r21-cs-mini-range"
                  aria-label={`${meta.label} Center`}
                  min={-0.5}
                  max={0.5}
                  step={0.005}
                  value={vec.center}
                  disabled={disabled || !vec.enabled}
                  onPointerDown={() => onStartEdit?.()}
                  onDoubleClick={() => {
                    onStartEdit?.();
                    patchSlice(id, { center: 0 });
                  }}
                  onChange={(e) => patchSlice(id, { center: Number(e.target.value) })}
                />
              </div>

              {/* Hue Slider with rainbow gradient track */}
              <div className="r21-cs-slider-block">
                <div className="r21-cs-slider-meta">
                  <span>Hue</span>
                  <span className="r21-mono">{vec.hue.toFixed(3)}</span>
                </div>
                <input
                  type="range"
                  className="r21-cs-mini-range is-hue"
                  aria-label={`${meta.label} Hue`}
                  min={-0.5}
                  max={0.5}
                  step={0.005}
                  value={vec.hue}
                  disabled={disabled || !vec.enabled}
                  onPointerDown={() => onStartEdit?.()}
                  onDoubleClick={() => {
                    onStartEdit?.();
                    patchSlice(id, { hue: 0 });
                  }}
                  onChange={(e) => patchSlice(id, { hue: Number(e.target.value) })}
                />
              </div>

              {/* Dual Vertical Gradient Faders: Density & Saturation */}
              <div className="r21-cs-faders-row">
                <VerticalSliceFader
                  label={`${meta.label} Density`}
                  value={vec.density}
                  defaultValue={0}
                  min={-1}
                  max={1}
                  colorHex={meta.hex}
                  kind="density"
                  disabled={disabled || !vec.enabled}
                  onStartEdit={onStartEdit}
                  onChange={(v) => patchSlice(id, { density: v })}
                />
                <VerticalSliceFader
                  label={`${meta.label} Saturation`}
                  value={vec.saturation}
                  defaultValue={1}
                  min={0}
                  max={2}
                  colorHex={meta.hex}
                  kind="saturation"
                  disabled={disabled || !vec.enabled}
                  onStartEdit={onStartEdit}
                  onChange={(v) => patchSlice(id, { saturation: v })}
                />
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};
