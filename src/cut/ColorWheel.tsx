import { useRef, type PointerEvent as ReactPointerEvent } from 'react';
import { RotateCcw } from 'lucide-react';
import { DEFAULT_COLOR_WHEEL, type ColorWheelValue } from './types';

interface ColorWheelProps {
  id: string;
  label: string;
  value: ColorWheelValue;
  onChange: (next: ColorWheelValue) => void;
}

/**
 * DaVinci Resolve-style interactive 3-way color wheel (Lift / Gamma / Gain).
 * Dragging the puck adjusts chromatic R/G/B balance; the master slider adjusts Y luminance.
 */
export function ColorWheel({ id, label, value, onChange }: ColorWheelProps) {
  const wheelRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);

  // Convert R/G/B (-1..1) back to 2D wheel vector (x, y in -1..1)
  const puckX = Math.max(-0.92, Math.min(0.92, (value.b - value.r) * 0.72));
  const puckY = Math.max(
    -0.92,
    Math.min(0.92, (value.g - (value.r + value.b) * 0.5) * 0.85),
  );

  const updateFromPointer = (e: ReactPointerEvent<HTMLDivElement>) => {
    const el = wheelRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const radius = rect.width / 2;

    let nx = (e.clientX - cx) / radius;
    let ny = (e.clientY - cy) / radius;
    const mag = Math.hypot(nx, ny);
    if (mag > 1) {
      nx /= mag;
      ny /= mag;
    }

    // Map polar angle on chromatic wheel to balanced RGB offsets
    const r = Number(Math.max(-1, Math.min(1, -nx * 0.85 - ny * 0.45)).toFixed(2));
    const g = Number(Math.max(-1, Math.min(1, ny * 0.95)).toFixed(2));
    const b = Number(Math.max(-1, Math.min(1, nx * 0.85 - ny * 0.45)).toFixed(2));

    onChange({ ...value, r, g, b });
  };

  return (
    <div className="cut-wheel-card">
      <div className="cut-wheel-header">
        <span className="cut-wheel-title">{label}</span>
        <button
          id={`${id}-reset`}
          type="button"
          className="cut-micro-btn"
          title={`Reset ${label}`}
          onClick={() => onChange({ ...DEFAULT_COLOR_WHEEL })}
        >
          <RotateCcw size={11} />
        </button>
      </div>

      <div
        ref={wheelRef}
        id={id}
        className="cut-color-wheel"
        role="slider"
        aria-label={`${label} color wheel`}
        aria-valuenow={Math.round(value.y * 100)}
        tabIndex={0}
        onDoubleClick={() => onChange({ ...DEFAULT_COLOR_WHEEL })}
        onPointerDown={(e) => {
          draggingRef.current = true;
          e.currentTarget.setPointerCapture(e.pointerId);
          updateFromPointer(e);
        }}
        onPointerMove={(e) => {
          if (draggingRef.current) updateFromPointer(e);
        }}
        onPointerUp={() => {
          draggingRef.current = false;
        }}
      >
        <div className="cut-wheel-crosshair-h" />
        <div className="cut-wheel-crosshair-v" />
        <div
          className="cut-wheel-puck"
          style={{
            left: `${50 + puckX * 44}%`,
            top: `${50 + puckY * 44}%`,
          }}
        />
      </div>

      <label className="cut-wheel-luma-row">
        <span className="mono">Y {value.y >= 0 ? `+${value.y.toFixed(2)}` : value.y.toFixed(2)}</span>
        <input
          id={`${id}-y`}
          type="range"
          min={-1}
          max={1}
          step={0.02}
          value={value.y}
          onChange={(e) => onChange({ ...value, y: Number(e.target.value) })}
          className="range-input"
        />
      </label>

      <div className="cut-wheel-rgb mono">
        <span>R {value.r.toFixed(2)}</span>
        <span>G {value.g.toFixed(2)}</span>
        <span>B {value.b.toFixed(2)}</span>
      </div>
    </div>
  );
}
