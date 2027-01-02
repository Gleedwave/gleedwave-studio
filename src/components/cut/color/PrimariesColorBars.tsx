import React, { useEffect, useRef } from 'react';
import { RotateCcw } from 'lucide-react';
import {
  DEFAULT_COLOR_WHEEL,
  type ColorWheelValue,
} from '../../../cut/types';

export interface PrimariesColorBarsProps {
  lift: ColorWheelValue;
  gamma: ColorWheelValue;
  gain: ColorWheelValue;
  offset: ColorWheelValue;
  disabled?: boolean;
  onStartEdit?: () => void;
  onChangeLift: (next: ColorWheelValue) => void;
  onChangeGamma: (next: ColorWheelValue) => void;
  onChangeGain: (next: ColorWheelValue) => void;
  onChangeOffset: (next: ColorWheelValue) => void;
}

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));

interface VerticalChannelBarProps {
  channel: 'y' | 'r' | 'g' | 'b';
  section: 'Lift' | 'Gamma' | 'Gain' | 'Offset';
  value: number; // -1 .. 1
  disabled?: boolean;
  onStartEdit?: () => void;
  onChange: (nextVal: number) => void;
}

const VerticalChannelBar: React.FC<VerticalChannelBarProps> = ({
  channel,
  section,
  value,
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
    const mapped = clamp(Number(((norm - 0.5) * 2).toFixed(3)), -1, 1);
    onChange(mapped);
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

  // Position of handle in percentage from bottom (0..100), center = 50%
  const handlePct = clamp(50 + value * 46, 4, 96);
  const isGain = section === 'Gain';
  const isOffset = section === 'Offset';

  // For Gain, Picture 2 shows filled gradient from bottom up to handle;
  // for Lift/Gamma/Offset, fill extends from center line (50%) toward handle.
  const fillBottom = isGain ? 0 : Math.min(50, handlePct);
  const fillHeight = isGain ? handlePct : Math.abs(handlePct - 50);

  return (
    <div
      ref={trackRef}
      role="slider"
      tabIndex={disabled ? -1 : 0}
      aria-label={`${section} ${channel.toUpperCase()} Bar`}
      aria-valuemin={-1}
      aria-valuemax={1}
      aria-valuenow={Number(value.toFixed(2))}
      className={`r21-cbar-track ch-${channel} ${disabled ? 'disabled' : ''}`}
      title={`Drag vertically to adjust ${section} ${channel.toUpperCase()} · Double-click to reset`}
      onPointerDown={handlePointerDown}
      onDoubleClick={() => {
        if (disabled) return;
        onStartEdit?.();
        onChange(0);
      }}
    >
      {isOffset && <span className="r21-cbar-chevron top" aria-hidden="true">⌃</span>}
      <div
        className={`r21-cbar-fill ch-${channel}`}
        style={{
          bottom: `${fillBottom}%`,
          height: `${fillHeight}%`,
        }}
      />
      <div
        className={`r21-cbar-thumb ch-${channel}`}
        style={{ bottom: `calc(${handlePct}% - 4px)` }}
      />
      {isOffset && <span className="r21-cbar-chevron bottom" aria-hidden="true">⌄</span>}
    </div>
  );
};

interface ColorBarGroupProps {
  id: string;
  label: 'Lift' | 'Gamma' | 'Gain' | 'Offset';
  value: ColorWheelValue;
  disabled?: boolean;
  onStartEdit?: () => void;
  onChange: (next: ColorWheelValue) => void;
}

const ColorBarGroup: React.FC<ColorBarGroupProps> = ({
  id,
  label,
  value,
  disabled,
  onStartEdit,
  onChange,
}) => {
  const dialCleanupRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      dialCleanupRef.current?.();
    };
  }, []);

  const isOffset = label === 'Offset';
  const channels: Array<'y' | 'r' | 'g' | 'b'> = isOffset
    ? ['r', 'g', 'b']
    : ['y', 'r', 'g', 'b'];

  const fmtVal = (ch: 'y' | 'r' | 'g' | 'b') => {
    const raw = value[ch];
    if (label === 'Gain') return (1 + raw).toFixed(2);
    if (label === 'Offset') return (25 + raw * 25).toFixed(2);
    return raw.toFixed(2);
  };

  const handleDialDown = (e: React.PointerEvent<HTMLDivElement>) => {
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

  const dialShiftPx = Math.round(value.y * 18);

  return (
    <div className="r21-cbar-group" data-testid={id}>
      <div className="r21-wheel-head">
        <span className="r21-wheel-title">{label}</span>
        <button
          type="button"
          className="r21-wheel-reset"
          title={`Reset ${label}`}
          aria-label={`Reset ${label}`}
          disabled={disabled}
          onClick={() => {
            if (disabled) return;
            onStartEdit?.();
            onChange({ ...DEFAULT_COLOR_WHEEL });
          }}
        >
          <RotateCcw size={10} />
        </button>
      </div>

      {/* Vertical Channel Faders with center baseline */}
      <div className={`r21-cbar-faders ${isOffset ? 'cols-3' : 'cols-4'}`}>
        <div className="r21-cbar-midline" aria-hidden="true" />
        {channels.map((ch) => (
          <VerticalChannelBar
            key={ch}
            channel={ch}
            section={label}
            value={value[ch]}
            disabled={disabled}
            onStartEdit={onStartEdit}
            onChange={(nextVal) => onChange({ ...value, [ch]: nextVal })}
          />
        ))}
      </div>

      {/* Underlined Y/R/G/B Numeric Readouts */}
      <div className={`r21-wheel-readouts ${isOffset ? 'cols-3' : 'cols-4'}`}>
        {channels.map((ch) => (
          <span key={ch} className={`r21-wheel-ch ch-${ch}`} title={`${label} ${ch.toUpperCase()}`}>
            {fmtVal(ch)}
          </span>
        ))}
      </div>

      {/* Ribbed Master Luminance Scrubber Dial */}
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

export const PrimariesColorBars: React.FC<PrimariesColorBarsProps> = ({
  lift,
  gamma,
  gain,
  offset,
  disabled,
  onStartEdit,
  onChangeLift,
  onChangeGamma,
  onChangeGain,
  onChangeOffset,
}) => {
  return (
    <div className="r21-cbars-grid" data-testid="primaries-color-bars">
      <ColorBarGroup
        id="color-bar-lift"
        label="Lift"
        value={lift}
        disabled={disabled}
        onStartEdit={onStartEdit}
        onChange={onChangeLift}
      />
      <ColorBarGroup
        id="color-bar-gamma"
        label="Gamma"
        value={gamma}
        disabled={disabled}
        onStartEdit={onStartEdit}
        onChange={onChangeGamma}
      />
      <ColorBarGroup
        id="color-bar-gain"
        label="Gain"
        value={gain}
        disabled={disabled}
        onStartEdit={onStartEdit}
        onChange={onChangeGain}
      />
      <ColorBarGroup
        id="color-bar-offset"
        label="Offset"
        value={offset}
        disabled={disabled}
        onStartEdit={onStartEdit}
        onChange={onChangeOffset}
      />
    </div>
  );
};
