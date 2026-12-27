import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Italic,
  Strikethrough,
  Underline,
} from 'lucide-react';
import { FontPicker } from '../components/FontPicker';
import type { BrandKit } from '../utils/brainStore';
import { resolveClipBackground, resolveClipShadow } from './textEngine';
import type { TextAlign, TextCase, TextClip, TitleAnimationId } from './types';
import type { TitlePresetItem } from './VnMediaLibrary';

interface TextInspectorProps {
  clip: TextClip;
  brandKit: BrandKit;
  titlePresets: TitlePresetItem[];
  onPatch: (id: string, patch: Partial<TextClip>) => void;
  onStatus: (msg: string) => void;
}

const WEIGHTS: [number, string][] = [
  [100, 'Thin'],
  [200, 'Extra Light'],
  [300, 'Light'],
  [400, 'Regular'],
  [500, 'Medium'],
  [600, 'Semi Bold'],
  [700, 'Bold'],
  [800, 'Extra Bold'],
  [900, 'Black'],
];

const CASES: [TextCase, string][] = [
  ['none', 'Aa'],
  ['upper', 'AA'],
  ['lower', 'aa'],
  ['title', 'Ab'],
];

const ANIMS: [TitleAnimationId, string][] = [
  ['none', 'None'],
  ['fade', 'Fade'],
  ['slide', 'Slide'],
  ['pop', 'Pop'],
  ['typewriter', 'Typewriter'],
  ['glitch', 'Glitch'],
];

function Slider({
  label,
  value,
  min,
  max,
  step,
  unit,
  digits = 0,
  onChange,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  unit?: string;
  digits?: number;
  onChange: (v: number) => void;
}) {
  return (
    <label className="control-row">
      <span className="control-label-row">
        <span>{label}</span>
        <span className="mono">
          {value.toFixed(digits)}
          {unit ?? ''}
        </span>
      </span>
      <input
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="range-input"
      />
    </label>
  );
}

export function TextInspector({
  clip,
  brandKit,
  titlePresets,
  onPatch,
  onStatus,
}: TextInspectorProps) {
  const patch = (p: Partial<TextClip>) => onPatch(clip.id, p);
  const bg = resolveClipBackground(clip);
  const shadow = resolveClipShadow(clip) ?? {
    color: '#000000',
    opacity: 0,
    blur: 8,
    distance: 2,
  };
  const weight = clip.fontWeight ?? 700;
  const align = clip.align ?? 'center';
  const textCase = clip.textCase ?? 'none';
  const toHex = (c: string) => (/^#[0-9a-f]{6}$/i.test(c) ? c : '#0f172a');

  const setBg = (p: Partial<typeof bg>) =>
    patch({ background: { ...bg, ...p }, pillBg: (p.enabled ?? bg.enabled) });
  const setShadow = (p: Partial<typeof shadow>) =>
    patch({ shadow: { ...shadow, ...p }, textShadow: true });

  const swatches = [
    brandKit.primaryColor,
    brandKit.accentColor,
    brandKit.secondaryColor,
    '#ffffff',
    '#facc15',
    '#f87171',
    '#34d399',
    '#60a5fa',
    '#a78bfa',
    '#000000',
  ];

  return (
    <div className="te-inspector">
      <div className="te-insp-group">
        <div className="te-insp-title">Typography</div>
        <textarea
          id="cut-t1-text-input"
          className="cut-nle-input te-insp-textarea"
          rows={3}
          dir={clip.textDirection ?? 'auto'}
          value={clip.text}
          placeholder="Type your text…"
          onChange={(e) => patch({ text: e.target.value })}
        />
        <label className="control-row">
          <span className="control-label-row">Subtitle</span>
          <input
            type="text"
            dir={clip.textDirection ?? 'auto'}
            className="cut-nle-input"
            value={clip.subtitle ?? ''}
            onChange={(e) => patch({ subtitle: e.target.value })}
          />
        </label>
        <div className="control-row">
          <span className="control-label-row">Font Family</span>
          <FontPicker
            id="cut-t1-font-picker"
            compact
            align="right"
            value={
              clip.fontFamily ||
              'system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif'
            }
            brandFonts={brandKit.fonts}
            ariaLabel="Title font family"
            onChange={(cssFamily, displayName, meta) => {
              patch({
                fontFamily: cssFamily,
                ...(meta?.rtl ? { textDirection: 'rtl' as const } : {}),
              });
              onStatus(`Applied font "${displayName}".`);
            }}
          />
        </div>
        <label className="control-row">
          <span className="control-label-row">Font Weight</span>
          <select
            id="insp-t1-weight"
            className="cut-nle-input"
            value={weight}
            onChange={(e) => patch({ fontWeight: Number(e.target.value) })}
          >
            {WEIGHTS.map(([w, name]) => (
              <option key={w} value={w}>
                {w} · {name}
              </option>
            ))}
          </select>
        </label>
        <div className="te-btn-row">
          <button
            type="button"
            id="insp-t1-bold"
            title="Bold"
            className={`te-icon-btn ${weight >= 700 ? 'active' : ''}`}
            onClick={() => patch({ fontWeight: weight >= 700 ? 400 : 700 })}
          >
            <Bold size={13} />
          </button>
          <button
            type="button"
            id="insp-t1-italic"
            title="Italic"
            className={`te-icon-btn ${clip.italic ? 'active' : ''}`}
            onClick={() => patch({ italic: !clip.italic })}
          >
            <Italic size={13} />
          </button>
          <button
            type="button"
            id="insp-t1-underline"
            title="Underline"
            className={`te-icon-btn ${clip.underline ? 'active' : ''}`}
            onClick={() => patch({ underline: !clip.underline })}
          >
            <Underline size={13} />
          </button>
          <button
            type="button"
            id="insp-t1-strike"
            title="Strikethrough"
            className={`te-icon-btn ${clip.strikethrough ? 'active' : ''}`}
            onClick={() => patch({ strikethrough: !clip.strikethrough })}
          >
            <Strikethrough size={13} />
          </button>
          <span className="te-btn-sep" />
          {CASES.map(([id, label]) => (
            <button
              key={id}
              type="button"
              title={`Case: ${id}`}
              className={`te-icon-btn ${textCase === id ? 'active' : ''}`}
              onClick={() => patch({ textCase: id })}
            >
              {label}
            </button>
          ))}
          <button
            id="insp-t1-rtl"
            type="button"
            title="Toggle right-to-left"
            className={`te-icon-btn ${clip.textDirection === 'rtl' ? 'active' : ''}`}
            aria-pressed={clip.textDirection === 'rtl'}
            onClick={() =>
              patch({ textDirection: clip.textDirection === 'rtl' ? 'auto' : 'rtl' })
            }
          >
            RTL
          </button>
        </div>
        <Slider
          label="Font Size"
          value={clip.fontSize}
          min={12}
          max={96}
          step={1}
          unit="px"
          onChange={(v) => patch({ fontSize: v })}
        />
        <Slider
          label="Line Height"
          value={clip.lineHeight ?? 1.2}
          min={0.9}
          max={2}
          step={0.05}
          digits={2}
          onChange={(v) => patch({ lineHeight: v })}
        />
        <Slider
          label="Letter Spacing"
          value={clip.letterSpacing ?? 0}
          min={-2}
          max={12}
          step={0.5}
          digits={1}
          unit="px"
          onChange={(v) => patch({ letterSpacing: v })}
        />
        <Slider
          label="Scale"
          value={Math.round((clip.scale ?? 1) * 100)}
          min={25}
          max={300}
          step={1}
          unit="%"
          onChange={(v) => patch({ scale: v / 100 })}
        />
        <Slider
          label="Rotation"
          value={clip.rotation ?? 0}
          min={-180}
          max={180}
          step={1}
          unit="°"
          onChange={(v) => patch({ rotation: v })}
        />
        <Slider
          label="Opacity"
          value={Math.round((clip.opacity ?? 1) * 100)}
          min={5}
          max={100}
          step={1}
          unit="%"
          onChange={(v) => patch({ opacity: v / 100 })}
        />
        <div className="te-btn-row" role="group" aria-label="Text alignment">
          {(
            [
              ['left', AlignLeft],
              ['center', AlignCenter],
              ['right', AlignRight],
            ] as [TextAlign, typeof AlignLeft][]
          ).map(([id, Icon]) => (
            <button
              key={id}
              type="button"
              title={`Align ${id}`}
              className={`te-icon-btn ${align === id ? 'active' : ''}`}
              onClick={() => patch({ align: id })}
            >
              <Icon size={13} />
            </button>
          ))}
        </div>
      </div>

      <div className="te-insp-group">
        <div className="te-insp-title">
          <span>Fill &amp; Stroke</span>
          <div className="te-fill-mode-seg" role="group" aria-label="Fill mode">
            <button
              type="button"
              className={`cut-micro-btn ${!clip.fillGradient?.enabled ? 'active' : ''}`}
              onClick={() =>
                patch({
                  fillGradient: {
                    enabled: false,
                    from: clip.fillGradient?.from ?? '#7C5CFF',
                    to: clip.fillGradient?.to ?? '#EC4899',
                    angle: clip.fillGradient?.angle ?? 90,
                  },
                })
              }
            >
              Solid
            </button>
            <button
              type="button"
              className={`cut-micro-btn ${clip.fillGradient?.enabled ? 'active' : ''}`}
              onClick={() =>
                patch({
                  fillGradient: {
                    enabled: true,
                    from: clip.fillGradient?.from ?? '#7C5CFF',
                    to: clip.fillGradient?.to ?? '#EC4899',
                    angle: clip.fillGradient?.angle ?? 90,
                  },
                })
              }
            >
              Gradient
            </button>
          </div>
        </div>
        {clip.fillGradient?.enabled ? (
          <div className="te-inline-row" style={{ marginBottom: 6 }}>
            <label className="te-inline-label">
              <span>From</span>
              <input
                type="color"
                aria-label="Gradient start color"
                value={toHex(clip.fillGradient.from)}
                onChange={(e) =>
                  patch({
                    fillGradient: {
                      ...clip.fillGradient!,
                      from: e.target.value,
                    },
                  })
                }
              />
            </label>
            <label className="te-inline-label">
              <span>To</span>
              <input
                type="color"
                aria-label="Gradient end color"
                value={toHex(clip.fillGradient.to)}
                onChange={(e) =>
                  patch({
                    fillGradient: {
                      ...clip.fillGradient!,
                      to: e.target.value,
                    },
                  })
                }
              />
            </label>
            <div style={{ flex: 1 }}>
              <Slider
                label="Angle"
                value={clip.fillGradient.angle ?? 90}
                min={0}
                max={360}
                step={5}
                unit="°"
                onChange={(v) =>
                  patch({
                    fillGradient: {
                      ...clip.fillGradient!,
                      angle: v,
                    },
                  })
                }
              />
            </div>
          </div>
        ) : (
          <div className="te-swatch-row">
            {swatches.map((hex, i) => (
              <button
                key={`${hex}-${i}`}
                type="button"
                title={`Apply ${hex}`}
                className={`te-swatch ${clip.color.toLowerCase() === hex.toLowerCase() ? 'active' : ''}`}
                style={{ background: hex }}
                onClick={() => patch({ color: hex })}
              />
            ))}
            <input
              type="color"
              aria-label="Text color"
              value={toHex(clip.color)}
              onChange={(e) => patch({ color: e.target.value })}
            />
          </div>
        )}
        <div className="te-inline-row">
          <label className="te-inline-label">
            <span>Stroke</span>
            <input
              type="color"
              aria-label="Stroke color"
              value={toHex(clip.strokeColor ?? '#020617')}
              onChange={(e) => patch({ strokeColor: e.target.value })}
            />
          </label>
          <div style={{ flex: 1 }}>
            <Slider
              label="Stroke Width"
              value={clip.strokeWidth ?? 0}
              min={0}
              max={8}
              step={0.5}
              digits={1}
              unit="px"
              onChange={(v) => patch({ strokeWidth: v })}
            />
          </div>
        </div>
      </div>

      <div className="te-insp-group">
        <div className="te-insp-title">
          <span>Drop Shadow</span>
          <input
            id="insp-t1-shadow"
            type="checkbox"
            aria-label="Enable drop shadow"
            checked={shadow.opacity > 0}
            onChange={(e) =>
              e.target.checked
                ? setShadow({ opacity: shadow.opacity > 0 ? shadow.opacity : 0.6 })
                : patch({ shadow: { ...shadow, opacity: 0 }, textShadow: false })
            }
          />
        </div>
        <div className="te-inline-row">
          <label className="te-inline-label">
            <span>Color</span>
            <input
              type="color"
              aria-label="Shadow color"
              value={toHex(shadow.color)}
              onChange={(e) => setShadow({ color: e.target.value })}
            />
          </label>
          <div style={{ flex: 1 }}>
            <Slider
              label="Opacity"
              value={Math.round(shadow.opacity * 100)}
              min={0}
              max={100}
              step={1}
              unit="%"
              onChange={(v) => setShadow({ opacity: v / 100 })}
            />
          </div>
        </div>
        <Slider
          label="Blur"
          value={shadow.blur}
          min={0}
          max={40}
          step={1}
          unit="px"
          onChange={(v) => setShadow({ blur: v })}
        />
        <Slider
          label="Distance"
          value={shadow.distance}
          min={0}
          max={30}
          step={1}
          unit="px"
          onChange={(v) => setShadow({ distance: v })}
        />
      </div>

      <div className="te-insp-group">
        <div className="te-insp-title">
          <span>Background Box</span>
          <input
            id="insp-t1-pill-bg"
            type="checkbox"
            aria-label="Enable background box"
            checked={bg.enabled}
            onChange={(e) => setBg({ enabled: e.target.checked })}
          />
        </div>
        <div className="te-inline-row">
          <label className="te-inline-label">
            <span>Color</span>
            <input
              type="color"
              aria-label="Background color"
              value={toHex(bg.color)}
              onChange={(e) => setBg({ color: e.target.value })}
            />
          </label>
          <div style={{ flex: 1 }}>
            <Slider
              label="Opacity"
              value={Math.round(bg.opacity * 100)}
              min={0}
              max={100}
              step={1}
              unit="%"
              onChange={(v) => setBg({ opacity: v / 100 })}
            />
          </div>
        </div>
        <Slider
          label="Corner Radius"
          value={bg.radius}
          min={0}
          max={60}
          step={1}
          unit="px"
          onChange={(v) => setBg({ radius: v })}
        />
        <Slider
          label="Padding X"
          value={bg.padX ?? 28}
          min={0}
          max={64}
          step={1}
          unit="px"
          onChange={(v) => setBg({ padX: v })}
        />
        <Slider
          label="Padding Y"
          value={bg.padY ?? 14}
          min={0}
          max={48}
          step={1}
          unit="px"
          onChange={(v) => setBg({ padY: v })}
        />
      </div>

      <div className="te-insp-group">
        <div className="te-insp-title">Animations</div>
        <div className="te-btn-row">
          {ANIMS.map(([id, label]) => (
            <button
              key={id}
              id={`insp-t1-anim-${id}`}
              type="button"
              className={`cut-micro-btn ${(clip.animation ?? 'none') === id ? 'active' : ''}`}
              onClick={() => patch({ animation: id })}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {titlePresets.length > 0 && (
        <div className="te-insp-group">
          <div className="te-insp-title">Quick Styles</div>
          <div className="cut-title-style-grid">
            {titlePresets.map((preset) => (
              <button
                key={preset.id}
                id={`insp-t1-preset-${preset.id}`}
                type="button"
                className="cut-title-style-chip"
                title={preset.desc}
                onClick={() => {
                  patch({
                    color: preset.clip.color,
                    bgColor: preset.clip.bgColor,
                    pillBg: preset.clip.pillBg,
                    textShadow: preset.clip.textShadow,
                    background: undefined,
                    shadow: undefined,
                    fontSize: preset.clip.fontSize,
                    position: preset.clip.position,
                    posX: preset.clip.posX,
                    posY: preset.clip.posY,
                    opacity: preset.clip.opacity,
                  });
                  onStatus(`Applied "${preset.label}" style.`);
                }}
              >
                {preset.label}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
