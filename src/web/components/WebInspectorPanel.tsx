import {
  AlignCenter,
  AlignHorizontalDistributeCenter,
  AlignLeft,
  AlignRight,
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  AlignVerticalJustifyStart,
  Link2,
  Link2Off,
  X,
} from 'lucide-react';
import { FontPicker } from '../../components/FontPicker';
import type {
  WebFillMode,
  WebLayoutMode,
  WebSection,
  WebTextTarget,
} from '../types';

interface WebInspectorPanelProps {
  section: WebSection | null;
  selectedElement: WebTextTarget;
  onSelectElement: (target: WebTextTarget) => void;
  onUpdateSection: (updater: (sec: WebSection) => WebSection) => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

export function WebInspectorPanel({
  section,
  selectedElement,
  onSelectElement,
  onUpdateSection,
  mobileOpen,
  onCloseMobile,
}: WebInspectorPanelProps) {
  if (!section) {
    return (
      <aside
        className={`web-inspector ${mobileOpen ? 'mobile-open' : ''}`}
        aria-label="Properties Inspector"
      >
        <div className="web-inspector-empty">
          Select a section on the canvas or in Page Layers to edit its properties.
        </div>
      </aside>
    );
  }

  const activeFontValue =
    selectedElement === 'body'
      ? section.typography.bodyFont
      : selectedElement === 'button'
        ? section.typography.buttonFont
        : section.typography.headingFont;

  const handleFontChange = (cssFontFamily: string, displayName: string) => {
    onUpdateSection((sec) => {
      const nextFont = displayName || cssFontFamily;
      if (selectedElement === 'body') {
        return { ...sec, typography: { ...sec.typography, bodyFont: nextFont } };
      }
      if (selectedElement === 'button') {
        return { ...sec, typography: { ...sec.typography, buttonFont: nextFont } };
      }
      return { ...sec, typography: { ...sec.typography, headingFont: nextFont } };
    });
  };

  const setPadding = (side: 'all' | 'top' | 'right' | 'bottom' | 'left', val: number) => {
    const safe = Math.max(0, Math.min(240, Number.isFinite(val) ? val : 0));
    onUpdateSection((sec) => {
      if (side === 'all' || sec.layout.paddingLinked) {
        return {
          ...sec,
          layout: {
            ...sec.layout,
            paddingTop: safe,
            paddingRight: safe,
            paddingBottom: safe,
            paddingLeft: safe,
          },
        };
      }
      const key =
        side === 'top'
          ? 'paddingTop'
          : side === 'right'
            ? 'paddingRight'
            : side === 'bottom'
              ? 'paddingBottom'
              : 'paddingLeft';
      return { ...sec, layout: { ...sec.layout, [key]: safe } };
    });
  };

  return (
    <aside
      id="web-properties-inspector"
      className={`web-inspector ${mobileOpen ? 'mobile-open' : ''}`}
      aria-label="Properties Inspector"
    >
      <div className="web-mobile-sheet-head">
        <span>Properties · {section.name}</span>
        <button
          type="button"
          className="web-icon-btn"
          aria-label="Close inspector"
          onClick={onCloseMobile}
        >
          <X size={15} />
        </button>
      </div>

      {/* Quick Alignment Bar */}
      <div className="web-align-bar" role="group" aria-label="Quick alignment">
        <button
          type="button"
          className={`web-align-btn ${section.layout.alignH === 'left' ? 'active' : ''}`}
          title="Align Left"
          aria-label="Align Left"
          onClick={() =>
            onUpdateSection((s) => ({
              ...s,
              layout: { ...s.layout, alignH: 'left' },
              typography: { ...s.typography, textAlign: 'left' },
            }))
          }
        >
          <AlignLeft size={14} />
        </button>
        <button
          type="button"
          className={`web-align-btn ${section.layout.alignH === 'center' ? 'active' : ''}`}
          title="Align Center"
          aria-label="Align Center"
          onClick={() =>
            onUpdateSection((s) => ({
              ...s,
              layout: { ...s.layout, alignH: 'center' },
              typography: { ...s.typography, textAlign: 'center' },
            }))
          }
        >
          <AlignCenter size={14} />
        </button>
        <button
          type="button"
          className={`web-align-btn ${section.layout.alignH === 'right' ? 'active' : ''}`}
          title="Align Right"
          aria-label="Align Right"
          onClick={() =>
            onUpdateSection((s) => ({
              ...s,
              layout: { ...s.layout, alignH: 'right' },
              typography: { ...s.typography, textAlign: 'right' },
            }))
          }
        >
          <AlignRight size={14} />
        </button>
        <span className="web-align-div" />
        <button
          type="button"
          className={`web-align-btn ${section.layout.alignV === 'top' ? 'active' : ''}`}
          title="Align Top"
          aria-label="Align Top"
          onClick={() =>
            onUpdateSection((s) => ({ ...s, layout: { ...s.layout, alignV: 'top' } }))
          }
        >
          <AlignVerticalJustifyStart size={14} />
        </button>
        <button
          type="button"
          className={`web-align-btn ${section.layout.alignV === 'middle' ? 'active' : ''}`}
          title="Align Middle"
          aria-label="Align Middle"
          onClick={() =>
            onUpdateSection((s) => ({ ...s, layout: { ...s.layout, alignV: 'middle' } }))
          }
        >
          <AlignVerticalJustifyCenter size={14} />
        </button>
        <button
          type="button"
          className={`web-align-btn ${section.layout.alignV === 'bottom' ? 'active' : ''}`}
          title="Align Bottom"
          aria-label="Align Bottom"
          onClick={() =>
            onUpdateSection((s) => ({ ...s, layout: { ...s.layout, alignV: 'bottom' } }))
          }
        >
          <AlignVerticalJustifyEnd size={14} />
        </button>
        <button
          type="button"
          className={`web-align-btn ${section.layout.distribute === 'between' ? 'active' : ''}`}
          title="Distribute Space Between"
          aria-label="Distribute Space"
          onClick={() =>
            onUpdateSection((s) => ({
              ...s,
              layout: {
                ...s.layout,
                distribute: s.layout.distribute === 'between' ? 'normal' : 'between',
              },
            }))
          }
        >
          <AlignHorizontalDistributeCenter size={14} />
        </button>
      </div>

      <div className="web-inspector-scroll">
        {/* 1. Layout */}
        <section className="web-prop-group">
          <div className="web-prop-head">
            <span>Layout</span>
            <span className="web-prop-tag">{section.kind}</span>
          </div>

          <div className="web-segmented-3">
            {(['auto', 'flex', 'grid'] as WebLayoutMode[]).map((m) => (
              <button
                key={m}
                type="button"
                className={`web-seg-btn ${section.layout.mode === m ? 'active' : ''}`}
                onClick={() =>
                  onUpdateSection((s) => ({ ...s, layout: { ...s.layout, mode: m } }))
                }
              >
                {m === 'auto' ? 'Auto Layout' : m === 'flex' ? 'Flex' : 'Grid'}
              </button>
            ))}
          </div>

          <div className="web-prop-row">
            <label htmlFor="web-prop-gap">Gap</label>
            <div className="web-num-unit">
              <input
                id="web-prop-gap"
                type="number"
                min={0}
                max={120}
                value={section.layout.gap}
                onChange={(e) =>
                  onUpdateSection((s) => ({
                    ...s,
                    layout: { ...s.layout, gap: Number(e.target.value) || 0 },
                  }))
                }
              />
              <span>px</span>
            </div>
          </div>

          <div className="web-prop-row">
            <span className="web-prop-label-row">
              Padding
              <button
                type="button"
                className="web-tiny-icon-btn"
                title={section.layout.paddingLinked ? 'Unlink padding sides' : 'Link all padding sides'}
                onClick={() =>
                  onUpdateSection((s) => ({
                    ...s,
                    layout: { ...s.layout, paddingLinked: !s.layout.paddingLinked },
                  }))
                }
              >
                {section.layout.paddingLinked ? <Link2 size={12} /> : <Link2Off size={12} />}
              </button>
            </span>
            <div className="web-dual-inputs">
              <div className="web-num-unit" title="Vertical Padding (Top/Bottom)">
                <input
                  aria-label="Padding Top"
                  type="number"
                  min={0}
                  max={240}
                  value={section.layout.paddingTop}
                  onChange={(e) => setPadding('top', Number(e.target.value))}
                />
                <span>Y</span>
              </div>
              <div className="web-num-unit" title="Horizontal Padding (Left/Right)">
                <input
                  aria-label="Padding Left"
                  type="number"
                  min={0}
                  max={240}
                  value={section.layout.paddingLeft}
                  onChange={(e) => {
                    const v = Number(e.target.value) || 0;
                    onUpdateSection((s) => ({
                      ...s,
                      layout: { ...s.layout, paddingLeft: v, paddingRight: v },
                    }));
                  }}
                />
                <span>X</span>
              </div>
            </div>
          </div>

          <div className="web-prop-row">
            <label htmlFor="web-prop-maxw">Width</label>
            <div className="web-dual-inputs">
              <input
                id="web-prop-maxw"
                type="text"
                className="web-text-mini"
                value={section.layout.maxWidth}
                onChange={(e) =>
                  onUpdateSection((s) => ({
                    ...s,
                    layout: { ...s.layout, maxWidth: e.target.value },
                  }))
                }
              />
              <input
                aria-label="Min Height"
                type="text"
                className="web-text-mini"
                value={section.layout.minHeight}
                onChange={(e) =>
                  onUpdateSection((s) => ({
                    ...s,
                    layout: { ...s.layout, minHeight: e.target.value },
                  }))
                }
              />
            </div>
          </div>
        </section>

        {/* 2. Typography (1,960-font FontPicker) */}
        <section className="web-prop-group">
          <div className="web-prop-head">
            <span>Typography</span>
            <div className="web-target-pills" role="group" aria-label="Typography target">
              {(['heading', 'body', 'button'] as WebTextTarget[]).map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`web-target-pill ${selectedElement === t ? 'active' : ''}`}
                  onClick={() => onSelectElement(t)}
                >
                  {t === 'heading' ? 'H1' : t === 'body' ? 'Body' : 'Btn'}
                </button>
              ))}
            </div>
          </div>

          <div className="web-font-picker-wrap">
            <FontPicker
              id="web-inspector-font-picker"
              value={activeFontValue}
              align="right"
              ariaLabel="Choose typography font family"
              onChange={handleFontChange}
            />
          </div>

          <div className="web-typo-grid">
            <select
              id="web-font-weight"
              className="web-select"
              aria-label="Font weight"
              value={section.typography.headingWeight}
              onChange={(e) =>
                onUpdateSection((s) => ({
                  ...s,
                  typography: { ...s.typography, headingWeight: Number(e.target.value) },
                }))
              }
            >
              <option value={300}>Light</option>
              <option value={400}>Regular</option>
              <option value={500}>Medium</option>
              <option value={600}>SemiBold</option>
              <option value={700}>Bold</option>
              <option value={800}>ExtraBold</option>
            </select>

            <div className="web-num-unit">
              <input
                id="web-font-size"
                type="number"
                min={12}
                max={120}
                aria-label="Font size"
                value={
                  selectedElement === 'body'
                    ? section.typography.bodySize
                    : section.typography.headingSize
                }
                onChange={(e) => {
                  const val = Math.max(11, Math.min(120, Number(e.target.value) || 16));
                  onUpdateSection((s) => ({
                    ...s,
                    typography:
                      selectedElement === 'body'
                        ? { ...s.typography, bodySize: val }
                        : { ...s.typography, headingSize: val },
                  }));
                }}
              />
              <span>px</span>
            </div>
          </div>

          <div className="web-prop-row">
            <label htmlFor="web-line-height">Line height</label>
            <div className="web-dual-inputs">
              <input
                id="web-line-height"
                type="number"
                step={0.05}
                min={0.9}
                max={2.4}
                className="web-text-mini"
                value={section.typography.lineHeight}
                onChange={(e) =>
                  onUpdateSection((s) => ({
                    ...s,
                    typography: {
                      ...s.typography,
                      lineHeight: Number(e.target.value) || 1.2,
                    },
                  }))
                }
              />
              <div className="web-num-unit" title="Letter spacing (em)">
                <input
                  aria-label="Letter spacing"
                  type="number"
                  step={0.01}
                  min={-0.1}
                  max={0.3}
                  value={section.typography.letterSpacing}
                  onChange={(e) =>
                    onUpdateSection((s) => ({
                      ...s,
                      typography: {
                        ...s.typography,
                        letterSpacing: Number(e.target.value) || 0,
                      },
                    }))
                  }
                />
                <span>em</span>
              </div>
            </div>
          </div>

          <div className="web-prop-row">
            <span>Colors</span>
            <div className="web-color-triplet">
              <label className="web-swatch-chip" title="Heading color">
                <input
                  type="color"
                  value={section.typography.headingColor}
                  onChange={(e) =>
                    onUpdateSection((s) => ({
                      ...s,
                      typography: { ...s.typography, headingColor: e.target.value },
                    }))
                  }
                />
                <span>Text</span>
              </label>
              <label className="web-swatch-chip" title="Accent / button color">
                <input
                  type="color"
                  value={section.typography.accentColor}
                  onChange={(e) =>
                    onUpdateSection((s) => ({
                      ...s,
                      typography: { ...s.typography, accentColor: e.target.value },
                    }))
                  }
                />
                <span>Accent</span>
              </label>
            </div>
          </div>
        </section>

        {/* 3. Fills & Gradients */}
        <section className="web-prop-group">
          <div className="web-prop-head">
            <span>Fills &amp; Gradients</span>
          </div>

          <select
            id="web-fill-mode"
            className="web-select"
            aria-label="Fill type"
            value={section.fill.mode}
            onChange={(e) =>
              onUpdateSection((s) => ({
                ...s,
                fill: { ...s.fill, mode: e.target.value as WebFillMode },
              }))
            }
          >
            <option value="solid">Solid Fill</option>
            <option value="linear">Linear Gradient</option>
            <option value="radial">Radial Gradient</option>
          </select>

          {section.fill.mode === 'solid' ? (
            <div className="web-fill-row">
              <label className="web-hex-box">
                <input
                  type="color"
                  value={section.fill.solidColor}
                  onChange={(e) =>
                    onUpdateSection((s) => ({
                      ...s,
                      fill: { ...s.fill, solidColor: e.target.value },
                    }))
                  }
                />
                <span>{section.fill.solidColor.toUpperCase()}</span>
              </label>
              <div className="web-num-unit web-pct-box">
                <input
                  aria-label="Fill opacity"
                  type="number"
                  min={0}
                  max={100}
                  value={section.fill.opacity}
                  onChange={(e) =>
                    onUpdateSection((s) => ({
                      ...s,
                      fill: {
                        ...s.fill,
                        opacity: Math.max(0, Math.min(100, Number(e.target.value) || 0)),
                      },
                    }))
                  }
                />
                <span>%</span>
              </div>
            </div>
          ) : (
            <div className="web-fill-row">
              <label className="web-hex-box" title="Gradient start">
                <input
                  type="color"
                  value={section.fill.gradientStart}
                  onChange={(e) =>
                    onUpdateSection((s) => ({
                      ...s,
                      fill: { ...s.fill, gradientStart: e.target.value },
                    }))
                  }
                />
                <span>{section.fill.gradientStart.toUpperCase()}</span>
              </label>
              <label className="web-hex-box" title="Gradient end">
                <input
                  type="color"
                  value={section.fill.gradientEnd}
                  onChange={(e) =>
                    onUpdateSection((s) => ({
                      ...s,
                      fill: { ...s.fill, gradientEnd: e.target.value },
                    }))
                  }
                />
                <span>{section.fill.gradientEnd.toUpperCase()}</span>
              </label>
              <div className="web-num-unit web-pct-box">
                <input
                  aria-label="Gradient angle"
                  type="number"
                  min={0}
                  max={360}
                  value={section.fill.gradientAngle}
                  onChange={(e) =>
                    onUpdateSection((s) => ({
                      ...s,
                      fill: { ...s.fill, gradientAngle: Number(e.target.value) || 0 },
                    }))
                  }
                />
                <span>°</span>
              </div>
            </div>
          )}
        </section>

        {/* 4. Effects */}
        <section className="web-prop-group">
          <div className="web-prop-head">
            <span>Effects</span>
          </div>

          <div className="web-prop-row">
            <label htmlFor="web-effect-blur">Backdrop Blur</label>
            <div className="web-num-unit">
              <input
                id="web-effect-blur"
                type="number"
                min={0}
                max={64}
                value={section.effects.backdropBlur}
                onChange={(e) =>
                  onUpdateSection((s) => ({
                    ...s,
                    effects: { ...s.effects, backdropBlur: Number(e.target.value) || 0 },
                  }))
                }
              />
              <span>px</span>
            </div>
          </div>

          <div className="web-prop-row">
            <label htmlFor="web-effect-border">Border</label>
            <div className="web-dual-inputs">
              <div className="web-num-unit">
                <input
                  id="web-effect-border"
                  type="number"
                  min={0}
                  max={12}
                  value={section.effects.borderWidth}
                  onChange={(e) =>
                    onUpdateSection((s) => ({
                      ...s,
                      effects: { ...s.effects, borderWidth: Number(e.target.value) || 0 },
                    }))
                  }
                />
                <span>px</span>
              </div>
              <label className="web-hex-box">
                <input
                  type="color"
                  value={section.effects.borderColor}
                  onChange={(e) =>
                    onUpdateSection((s) => ({
                      ...s,
                      effects: { ...s.effects, borderColor: e.target.value },
                    }))
                  }
                />
                <span>{section.effects.borderColor.toUpperCase()}</span>
              </label>
            </div>
          </div>

          <div className="web-prop-row">
            <label htmlFor="web-effect-radius">Radius &amp; Shadow</label>
            <div className="web-dual-inputs">
              <div className="web-num-unit">
                <input
                  id="web-effect-radius"
                  type="number"
                  min={0}
                  max={64}
                  value={section.effects.borderRadius}
                  onChange={(e) =>
                    onUpdateSection((s) => ({
                      ...s,
                      effects: { ...s.effects, borderRadius: Number(e.target.value) || 0 },
                    }))
                  }
                />
                <span>px</span>
              </div>
              <select
                aria-label="Drop shadow"
                className="web-select"
                value={section.effects.shadow}
                onChange={(e) =>
                  onUpdateSection((s) => ({
                    ...s,
                    effects: {
                      ...s.effects,
                      shadow: e.target.value as WebSection['effects']['shadow'],
                    },
                  }))
                }
              >
                <option value="none">No Shadow</option>
                <option value="sm">Soft SM</option>
                <option value="md">Medium</option>
                <option value="lg">Deep LG</option>
                <option value="glow">Accent Glow</option>
              </select>
            </div>
          </div>
        </section>

        {/* 5. Spacing & Margin */}
        <section className="web-prop-group">
          <div className="web-prop-head">
            <span>Spacing &amp; Margin</span>
          </div>
          <div className="web-margin-grid">
            {(['marginTop', 'marginRight', 'marginBottom', 'marginLeft'] as const).map((k) => (
              <div key={k} className="web-num-unit">
                <input
                  aria-label={k}
                  type="number"
                  min={0}
                  max={160}
                  value={section.spacing[k]}
                  onChange={(e) =>
                    onUpdateSection((s) => ({
                      ...s,
                      spacing: { ...s.spacing, [k]: Number(e.target.value) || 0 },
                    }))
                  }
                />
                <span>{k.replace('margin', '').slice(0, 1)}</span>
              </div>
            ))}
          </div>
        </section>
      </div>
    </aside>
  );
}
