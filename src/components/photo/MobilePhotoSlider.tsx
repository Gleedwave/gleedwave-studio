import { useCallback, useRef, useState } from 'react';

export interface MobilePhotoSliderProps {
  id?: string;
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  defaultValue?: number;
  disabled?: boolean;
  trackVariant?: 'default' | 'temp' | 'tint' | 'vibrance' | 'saturation' | 'hue';
  formatValue?: (val: number) => string;
  onBeginEdit?: () => void;
  onChange: (nextVal: number) => void;
  onCommitEdit?: () => void;
}

export function MobilePhotoSlider({
  id,
  label,
  value,
  min,
  max,
  step = 1,
  defaultValue = 0,
  disabled = false,
  trackVariant = 'default',
  formatValue,
  onBeginEdit,
  onChange,
  onCommitEdit,
}: MobilePhotoSliderProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const lastTapTimeRef = useRef(0);
  const lastTapValRef = useRef(value);
  const snappedZeroRef = useRef(false);
  const pulseTimerRef = useRef<number | null>(null);
  const [snapPulse, setSnapPulse] = useState(false);

  const isBipolar = min < 0 && max > 0;
  const span = Math.max(0.0001, max - min);
  const clamped = Math.max(min, Math.min(max, value));
  const pct = ((clamped - min) / span) * 100;
  const zeroPct = isBipolar ? ((0 - min) / span) * 100 : 0;
  const isModified = Math.abs(clamped - defaultValue) > Math.max(0.001, step * 0.25);

  const triggerSnapPulse = useCallback(() => {
    setSnapPulse(true);
    try {
      if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
        navigator.vibrate(8);
      }
    } catch {
      // ignore unsupported vibrate
    }
    if (pulseTimerRef.current !== null) {
      window.clearTimeout(pulseTimerRef.current);
    }
    pulseTimerRef.current = window.setTimeout(() => {
      setSnapPulse(false);
      pulseTimerRef.current = null;
    }, 240);
  }, []);

  const quantize = useCallback(
    (raw: number, allowMagneticZero: boolean) => {
      let v = Math.max(min, Math.min(max, raw));
      if (allowMagneticZero && isBipolar) {
        const snapThreshold = span * 0.022;
        if (Math.abs(v) <= snapThreshold) {
          v = 0;
          if (!snappedZeroRef.current) {
            snappedZeroRef.current = true;
            triggerSnapPulse();
          }
        } else {
          snappedZeroRef.current = false;
        }
      }
      const stepped = Math.round((v - min) / step) * step + min;
      const decimals = step < 1 ? Math.min(3, String(step).split('.')[1]?.length ?? 2) : 0;
      const fixed = Number(stepped.toFixed(decimals));
      return Math.max(min, Math.min(max, Object.is(fixed, -0) ? 0 : fixed));
    },
    [min, max, step, isBipolar, span, triggerSnapPulse],
  );

  const resetToDefault = useCallback(() => {
    if (disabled) return;
    onBeginEdit?.();
    onChange(defaultValue);
    triggerSnapPulse();
    onCommitEdit?.();
  }, [disabled, defaultValue, onBeginEdit, onChange, triggerSnapPulse, onCommitEdit]);

  const valueFromClientX = useCallback(
    (clientX: number, allowMagneticZero: boolean) => {
      const el = trackRef.current;
      if (!el) return clamped;
      const rect = el.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)));
      return quantize(min + ratio * span, allowMagneticZero);
    },
    [clamped, min, span, quantize],
  );

  const handleTrackPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled) return;
    e.stopPropagation();

    const now = Date.now();
    if (now - lastTapTimeRef.current < 300) {
      lastTapTimeRef.current = 0;
      resetToDefault();
      return;
    }
    lastTapTimeRef.current = now;
    lastTapValRef.current = value;

    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture unavailable
    }
    draggingRef.current = true;
    snappedZeroRef.current = isBipolar && Math.abs(value) < 0.0001;
    onBeginEdit?.();
    const nextVal = valueFromClientX(e.clientX, true);
    if (nextVal !== value) {
      onChange(nextVal);
    }
  };

  const handleTrackPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current || disabled) return;
    e.stopPropagation();
    const nextVal = valueFromClientX(e.clientX, true);
    if (nextVal !== value) {
      onChange(nextVal);
    }
  };

  const handleTrackPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    e.stopPropagation();
    draggingRef.current = false;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore
    }
    onCommitEdit?.();
  };

  const formattedVal = formatValue
    ? formatValue(clamped)
    : step < 1
      ? `${clamped > 0 && isBipolar ? '+' : ''}${clamped.toFixed(step <= 0.05 ? 2 : 1)}`
      : `${clamped > 0 && isBipolar ? '+' : ''}${Math.round(clamped)}`;

  const fillLeft = isBipolar ? Math.min(zeroPct, pct) : 0;
  const fillWidth = isBipolar ? Math.abs(pct - zeroPct) : pct;

  return (
    <div
      className={`lr-m-slider-row ${disabled ? 'is-disabled' : ''} ${snapPulse ? 'is-snapped' : ''}`}
      data-testid={id ? `${id}-row` : 'mobile-photo-slider'}
    >
      <button
        type="button"
        className={`lr-m-slider-badge mono ${isModified ? 'is-modified' : ''} ${snapPulse ? 'is-pulse' : ''}`}
        onClick={() => {
          const now = Date.now();
          if (now - lastTapTimeRef.current < 320) {
            lastTapTimeRef.current = 0;
            resetToDefault();
          } else {
            lastTapTimeRef.current = now;
          }
        }}
        onDoubleClick={(e) => {
          e.preventDefault();
          resetToDefault();
        }}
        title={`Double-tap to reset ${label}`}
        aria-label={`${label} value ${formattedVal}. Double-tap to reset`}
      >
        {formattedVal}
      </button>

      <div
        ref={trackRef}
        className={`lr-m-slider-scrub variant-${trackVariant}`}
        onPointerDown={handleTrackPointerDown}
        onPointerMove={handleTrackPointerMove}
        onPointerUp={handleTrackPointerUp}
        onPointerCancel={handleTrackPointerUp}
        onDoubleClick={(e) => {
          e.preventDefault();
          resetToDefault();
        }}
      >
        <div className="lr-m-slider-track">
          <div
            className="lr-m-slider-fill"
            style={{ left: `${fillLeft}%`, width: `${fillWidth}%` }}
          />
          {isBipolar && (
            <span
              className={`lr-m-slider-zero-tick ${Math.abs(clamped) < 0.001 ? 'at-zero' : ''}`}
              style={{ left: `${zeroPct}%` }}
              aria-hidden="true"
            />
          )}
        </div>
        <div
          className={`lr-m-slider-thumb ${snapPulse ? 'is-pulse' : ''} ${isModified ? 'is-modified' : ''}`}
          style={{ left: `${pct}%` }}
          aria-hidden="true"
        />

        {/* Accessible range input kept synced for keyboard & automated testing */}
        <input
          id={id}
          type="range"
          className="lr-m-slider-native-input"
          aria-label={label}
          min={min}
          max={max}
          step={step}
          value={clamped}
          disabled={disabled}
          onChange={(e) => {
            const raw = Number(e.target.value);
            const next = quantize(raw, false);
            onBeginEdit?.();
            onChange(next);
          }}
        />
      </div>
    </div>
  );
}
