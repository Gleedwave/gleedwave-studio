import React, { useCallback, useEffect, useRef } from 'react';
import { RotateCcw } from 'lucide-react';
import {
  DEFAULT_COLOR_WHEEL,
  DEFAULT_LOG_WHEELS,
  type ColorWheelValue,
  type LogColorWheelsState,
} from '../../../cut/types';

export interface PrimariesLogWheelsProps {
  logWheels: LogColorWheelsState;
  offset: ColorWheelValue;
  disabled?: boolean;
  onStartEdit?: () => void;
  onChangeLog: (patch: Partial<LogColorWheelsState>) => void;
  onChangeOffset: (next: ColorWheelValue) => void;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

interface LogWheelCellProps {
  id: string;
  label: 'Shadow' | 'Midtone' | 'Highlights' | 'Offset';
  value: ColorWheelValue;
  disabled?: boolean;
  onStartEdit?: () => void;
  onChange: (next: ColorWheelValue) => void;
}

const LogWheelCell: React.FC<LogWheelCellProps> = ({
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

  const handleWheelDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || e.button !== 0) return;
    e.preventDefault();
    onStartEdit?.();
    updateFromClientPos(e.clientX, e.clientY);

    const onMove = (ev: PointerEvent) => updateFromClientPos(ev.clientX, ev.clientY);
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

  const handleDialDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || e.button !== 0) return;
    e.preventDefault();
    onStartEdit?.();
    const startX = e.clientX;
    const startY = value.y;
    const onMove = (ev: PointerEvent) => {
      const dx = ev.clientX - startX;
      const nextY = clamp(Number((startY + dx / 90).toFixed(3)), -1, 1);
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

  const fmtVal = (ch: 'r' | 'g' | 'b') => {
    const raw = value[ch];
    if (label === 'Offset') return (25 + raw * 25).toFixed(2);
    return raw.toFixed(2);
  };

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
        aria-label={`${label} Log Wheel`}
        className={`r21-wheel-disc ${disabled ? 'disabled' : ''}`}
        title={`Drag to grade Log ${label} · Double-click to reset`}
        onPointerDown={handleWheelDown}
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

      {/* 3-Channel R / G / B Readouts (matching Picture 3) */}
      <div className="r21-wheel-readouts cols-3">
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

      <div
        className={`r21-wheel-dial ${disabled ? 'disabled' : ''}`}
        role="slider"
        tabIndex={disabled ? -1 : 0}
        aria-label={`${label} Master Luminance`}
        aria-valuemin={-1}
        aria-valuemax={1}
        aria-valuenow={Number(value.y.toFixed(2))}
        onPointerDown={handleDialDown}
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

export const PrimariesLogWheels: React.FC<PrimariesLogWheelsProps> = ({
  logWheels,
  offset,
  disabled,
  onStartEdit,
  onChangeLog,
  onChangeOffset,
}) => {
  const safeLog: LogColorWheelsState = {
    ...DEFAULT_LOG_WHEELS,
    ...logWheels,
    shadow: { ...DEFAULT_COLOR_WHEEL, ...(logWheels?.shadow ?? {}) },
    midtone: { ...DEFAULT_COLOR_WHEEL, ...(logWheels?.midtone ?? {}) },
    highlights: { ...DEFAULT_COLOR_WHEEL, ...(logWheels?.highlights ?? {}) },
  };

  return (
    <div className="r21-cd-wheels-row" data-testid="primaries-log-wheels">
      <LogWheelCell
        id="log-wheel-shadow"
        label="Shadow"
        value={safeLog.shadow}
        disabled={disabled}
        onStartEdit={onStartEdit}
        onChange={(next) => onChangeLog({ shadow: next })}
      />
      <LogWheelCell
        id="log-wheel-midtone"
        label="Midtone"
        value={safeLog.midtone}
        disabled={disabled}
        onStartEdit={onStartEdit}
        onChange={(next) => onChangeLog({ midtone: next })}
      />
      <LogWheelCell
        id="log-wheel-highlights"
        label="Highlights"
        value={safeLog.highlights}
        disabled={disabled}
        onStartEdit={onStartEdit}
        onChange={(next) => onChangeLog({ highlights: next })}
      />
      <LogWheelCell
        id="log-wheel-offset"
        label="Offset"
        value={offset}
        disabled={disabled}
        onStartEdit={onStartEdit}
        onChange={onChangeOffset}
      />
    </div>
  );
};
