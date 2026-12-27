import { useCallback, useEffect, useRef, useState } from 'react';
import { RotateCcw } from 'lucide-react';
import {
  createDefaultColorGrading,
  type ColorGradingConfig,
  type ColorWheelValue,
} from './types';

type WheelKey = 'midtones' | 'shadows' | 'highlights';

interface ColorGradingWheelsProps {
  value: ColorGradingConfig | undefined;
  disabled?: boolean;
  onBeginEdit: () => void;
  onChange: (next: ColorGradingConfig) => void;
}

function SingleColorWheel({
  id,
  label,
  wheel,
  active,
  disabled,
  onSelect,
  onBeginEdit,
  onChange,
}: {
  id: string;
  label: string;
  wheel: ColorWheelValue;
  active: boolean;
  disabled?: boolean;
  onSelect: () => void;
  onBeginEdit: () => void;
  onChange: (next: ColorWheelValue) => void;
}) {
  const wheelRef = useRef<HTMLDivElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const updateFromClient = useCallback(
    (clientX: number, clientY: number) => {
      const el = wheelRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const maxR = Math.max(8, rect.width / 2 - 4);
      const dx = clientX - cx;
      const dy = clientY - cy;
      const dist = Math.min(maxR, Math.hypot(dx, dy));
      const sat = Math.round((dist / maxR) * 100);
      // 0 deg = red at 3 o'clock -> CSS conic-gradient starts at 12 o'clock (red at top)
      let deg = (Math.atan2(dy, dx) * 180) / Math.PI + 90;
      if (deg < 0) deg += 360;
      onChange({ ...wheel, hue: Math.round(deg) % 360, sat });
    },
    [wheel, onChange],
  );

  useEffect(() => {
    if (!dragging) return;
    const onMove = (e: PointerEvent) => updateFromClient(e.clientX, e.clientY);
    const onUp = () => setDragging(false);
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [dragging, updateFromClient]);

  const rad = ((wheel.hue - 90) * Math.PI) / 180;
  const normR = (wheel.sat / 100) * 44; // percentage offset from center
  const puckX = 50 + Math.cos(rad) * normR;
  const puckY = 50 + Math.sin(rad) * normR;

  return (
    <div className={`photo-cg-wheel-wrap ${active ? 'active' : ''}`}>
      <div
        ref={wheelRef}
        id={id}
        role="slider"
        tabIndex={0}
        aria-label={`${label} color grading wheel`}
        aria-valuenow={wheel.sat}
        aria-valuemin={0}
        aria-valuemax={100}
        className="photo-cg-wheel"
        onPointerDown={(e) => {
          if (disabled) return;
          e.preventDefault();
          onSelect();
          onBeginEdit();
          setDragging(true);
          updateFromClient(e.clientX, e.clientY);
        }}
        onDoubleClick={() => {
          if (disabled) return;
          onBeginEdit();
          onChange({ hue: 0, sat: 0, lum: 0 });
        }}
        title={`${label} (drag to grade, double-click to reset)`}
      >
        <div className="photo-cg-wheel-center-dot" />
        <div
          className="photo-cg-wheel-puck"
          style={{ left: `${puckX}%`, top: `${puckY}%` }}
        />
      </div>
      <span className="photo-cg-wheel-label">{label}</span>
    </div>
  );
}

export function ColorGradingWheels({
  value,
  disabled,
  onBeginEdit,
  onChange,
}: ColorGradingWheelsProps) {
  const [activeWheel, setActiveWheel] = useState<WheelKey>('shadows');
  const cg = value ?? createDefaultColorGrading();

  const updateWheel = (key: WheelKey, next: ColorWheelValue) => {
    onChange({ ...cg, [key]: next });
  };

  const activeLabel =
    activeWheel === 'midtones'
      ? 'Midtones'
      : activeWheel === 'highlights'
        ? 'Highlights'
        : 'Shadows';
  const activeVal = cg[activeWheel];

  return (
    <div className="photo-cg-panel" data-testid="photo-color-grading-wheels">
      {/* 3-Way Pyramid Layout matching Lightroom / Lightcraft: Midtones top, Shadows & Highlights below */}
      <div className="photo-cg-pyramid">
        <div className="photo-cg-top-row">
          <SingleColorWheel
            id="photo-cg-wheel-midtones"
            label="Midtones"
            wheel={cg.midtones}
            active={activeWheel === 'midtones'}
            disabled={disabled}
            onSelect={() => setActiveWheel('midtones')}
            onBeginEdit={onBeginEdit}
            onChange={(next) => updateWheel('midtones', next)}
          />
        </div>
        <div className="photo-cg-bottom-row">
          <SingleColorWheel
            id="photo-cg-wheel-shadows"
            label="Shadows"
            wheel={cg.shadows}
            active={activeWheel === 'shadows'}
            disabled={disabled}
            onSelect={() => setActiveWheel('shadows')}
            onBeginEdit={onBeginEdit}
            onChange={(next) => updateWheel('shadows', next)}
          />
          <SingleColorWheel
            id="photo-cg-wheel-highlights"
            label="Highlights"
            wheel={cg.highlights}
            active={activeWheel === 'highlights'}
            disabled={disabled}
            onSelect={() => setActiveWheel('highlights')}
            onBeginEdit={onBeginEdit}
            onChange={(next) => updateWheel('highlights', next)}
          />
        </div>
      </div>

      {/* Per-Wheel Luminance Slider */}
      <div className="photo-slider-list" style={{ marginTop: 8 }}>
        <div className="photo-slider-row">
          <div className="photo-slider-head">
            <span>{activeLabel} Luminance</span>
            <div style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
              <span className="photo-slider-val mono">
                {activeVal.lum > 0 ? `+${activeVal.lum}` : activeVal.lum}
              </span>
              <button
                type="button"
                className="photo-icon-mini"
                style={{ width: 18, height: 18 }}
                title="Reset all Color Grading wheels"
                onClick={() => {
                  onBeginEdit();
                  onChange(createDefaultColorGrading());
                }}
              >
                <RotateCcw size={10} />
              </button>
            </div>
          </div>
          <input
            id={`photo-cg-lum-${activeWheel}`}
            type="range"
            min={-100}
            max={100}
            step={1}
            value={activeVal.lum}
            disabled={disabled}
            onPointerDown={onBeginEdit}
            onChange={(e) =>
              updateWheel(activeWheel, { ...activeVal, lum: Number(e.target.value) })
            }
            className="photo-range lr-slider"
          />
        </div>

        <div className="photo-slider-row">
          <div className="photo-slider-head">
            <span>Blending</span>
            <span className="photo-slider-val mono">{cg.blending}</span>
          </div>
          <input
            id="photo-cg-blending"
            type="range"
            min={0}
            max={100}
            step={1}
            value={cg.blending}
            disabled={disabled}
            onPointerDown={onBeginEdit}
            onChange={(e) => onChange({ ...cg, blending: Number(e.target.value) })}
            className="photo-range lr-slider"
          />
        </div>

        <div className="photo-slider-row">
          <div className="photo-slider-head">
            <span>Balance</span>
            <span className="photo-slider-val mono">
              {cg.balance > 0 ? `+${cg.balance}` : cg.balance}
            </span>
          </div>
          <input
            id="photo-cg-balance"
            type="range"
            min={-100}
            max={100}
            step={1}
            value={cg.balance}
            disabled={disabled}
            onPointerDown={onBeginEdit}
            onChange={(e) => onChange({ ...cg, balance: Number(e.target.value) })}
            className="photo-range lr-slider"
          />
        </div>
      </div>
    </div>
  );
}
