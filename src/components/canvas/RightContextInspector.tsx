import { useEffect, useMemo, useState } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  AlignHorizontalJustifyCenter,
  AlignHorizontalJustifyEnd,
  AlignHorizontalJustifyStart,
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  AlignVerticalJustifyStart,
  ArrowDown,
  ArrowUp,
  CaseUpper,
  FlipHorizontal2,
  FlipVertical2,
  Italic,
  Palette,
  RotateCcw,
  RotateCw,
  Shapes,
  Sparkles,
  Type,
  Underline,
  X,
} from 'lucide-react';
import type { CanvasLayer } from './types';
import type { AlignEdge } from './TopPropertyBar';
import { GoogleFontPicker } from '../GoogleFontPicker';
import {
  ensureFontLoaded,
  extractPrimaryFontFamily,
} from '../../utils/fontLibrary';
import {
  fetchLogoMarksManifest,
  getCachedLogoMarksManifest,
  LOGO_MARK_CATEGORIES,
  type LogoMarkCategory,
  type LogoMarkItem,
  type LogoMarksManifest,
} from '../../utils/logoMarksLibrary';
import { LogoMarkPreview } from './LogoMarkPreview';

const MARK_CATEGORY_SHORT_LABELS: Record<LogoMarkCategory, string> = {
  'Botanical & Floral': 'Botanical',
  'Café, Food & Bakery': 'Café & Food',
  'Craft, Salon & Local Business': 'Craft & Salon',
  'Outdoor, Coastal & Lifestyle': 'Outdoor',
};

const CURATED_STUDIO_FONTS: Array<{ family: string; cssStack: string; tag: string }> = [
  { family: 'Playfair Display', cssStack: '"Playfair Display", Georgia, serif', tag: 'Editorial Serif' },
  { family: 'Cormorant Garamond', cssStack: '"Cormorant Garamond", Georgia, serif', tag: 'Luxury Serif' },
  { family: 'Fraunces', cssStack: '"Fraunces", Georgia, serif', tag: 'Soft Serif' },
  { family: 'Cinzel', cssStack: '"Cinzel", Georgia, serif', tag: 'Classic Caps' },
  { family: 'Abril Fatface', cssStack: '"Abril Fatface", Georgia, serif', tag: 'Display Serif' },
  { family: 'Bricolage Grotesque', cssStack: '"Bricolage Grotesque", sans-serif', tag: 'Modern Sans' },
  { family: 'Inter', cssStack: '"Inter", system-ui, sans-serif', tag: 'Clean Sans' },
  { family: 'Space Grotesk', cssStack: '"Space Grotesk", sans-serif', tag: 'Geometric' },
  { family: 'Outfit', cssStack: '"Outfit", sans-serif', tag: 'Rounded Sans' },
  { family: 'DM Sans', cssStack: '"DM Sans", sans-serif', tag: 'UI Sans' },
  { family: 'Syne', cssStack: '"Syne", sans-serif', tag: 'Art Display' },
  { family: 'Lora', cssStack: '"Lora", Georgia, serif', tag: 'Book Serif' },
  { family: 'Bebas Neue', cssStack: '"Bebas Neue", Impact, sans-serif', tag: 'Condensed' },
  { family: 'Oswald', cssStack: '"Oswald", sans-serif', tag: 'Tall Sans' },
  { family: 'Pacifico', cssStack: '"Pacifico", cursive', tag: 'Script' },
  { family: 'JetBrains Mono', cssStack: '"JetBrains Mono", monospace', tag: 'Monospace' },
];

const QUICK_COLOR_SWATCHES = [
  '#1f3a2e',
  '#342016',
  '#142942',
  '#4a192c',
  '#8c3b2b',
  '#0f172a',
  '#475569',
  '#f2ede4',
  '#ffffff',
  '#eab308',
];

const WEIGHT_OPTIONS: Array<{ value: number; label: string }> = [
  { value: 400, label: 'Regular' },
  { value: 500, label: 'Medium' },
  { value: 600, label: 'SemiBold' },
  { value: 700, label: 'Bold' },
];

function formatWeightLabel(weight?: number, style?: 'normal' | 'italic'): string {
  const w = weight ?? 400;
  const base =
    w >= 700 ? 'Bold' : w >= 600 ? 'SemiBold' : w >= 500 ? 'Medium' : 'Regular';
  return `${base} ${w}${style === 'italic' ? ' · Italic' : ''}`;
}

interface RightContextInspectorProps {
  layer: CanvasLayer;
  hasQuickFill: boolean;
  onSwitchToQuickFill: () => void;
  onClose: () => void;
  onUpdateLayer: (layerId: string, patch: Partial<CanvasLayer>) => void;
  onSwapLogoMark?: (mark: LogoMarkItem) => void;
  onAlign: (edge: AlignEdge) => void;
  onReorder: (dir: 'up' | 'down') => void;
}

export function RightContextInspector({
  layer,
  hasQuickFill,
  onSwitchToQuickFill,
  onClose,
  onUpdateLayer,
  onSwapLogoMark,
  onAlign,
  onReorder,
}: RightContextInspectorProps) {
  const isText = layer.kind === 'text';
  const isIconOrShape = layer.kind === 'shape';
  const isLogoMark =
    isIconOrShape &&
    (layer.smartRole === 'logo-icon' ||
      Boolean(layer.logoMarkId) ||
      Boolean(layer.logoMarkUrl));

  const [marksManifest, setMarksManifest] = useState<LogoMarksManifest | null>(() =>
    getCachedLogoMarksManifest(),
  );
  const [marksLoading, setMarksLoading] = useState(false);
  const [activeMarkCategory, setActiveMarkCategory] = useState<LogoMarkCategory>(
    LOGO_MARK_CATEGORIES[0],
  );
  const [swappingMarkId, setSwappingMarkId] = useState<string | null>(null);
  const [fontsLoadedTick, setFontsLoadedTick] = useState(0);

  // Preload curated studio fonts when the Text Context Inspector opens so every
  // font option renders in its real typeface BEFORE the user clicks it.
  useEffect(() => {
    if (!isText) return;
    let cancelled = false;
    void Promise.all(
      CURATED_STUDIO_FONTS.map((f) => ensureFontLoaded(f.family, 400)),
    ).then(() => {
      if (!cancelled) setFontsLoadedTick((t) => t + 1);
    });
    return () => {
      cancelled = true;
    };
  }, [isText]);

  // Lazy-load the R2 logo-marks manifest once when an icon/logo mark is selected
  useEffect(() => {
    if (!isLogoMark) return;
    const cached = getCachedLogoMarksManifest();
    if (cached) {
      setMarksManifest(cached);
      return;
    }
    let cancelled = false;
    setMarksLoading(true);
    void fetchLogoMarksManifest().then((m) => {
      if (!cancelled) {
        setMarksManifest(m);
        setMarksLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isLogoMark]);

  // Auto-select the active mark's category
  useEffect(() => {
    if (!marksManifest || !layer.logoMarkId) return;
    const found = marksManifest.marks.find((m) => m.id === layer.logoMarkId);
    if (found && (LOGO_MARK_CATEGORIES as readonly string[]).includes(found.category)) {
      setActiveMarkCategory(found.category as LogoMarkCategory);
    }
  }, [marksManifest, layer.logoMarkId]);

  const activeFontFamily = useMemo(
    () => extractPrimaryFontFamily(layer.fontFamily || 'Inter') || 'Inter',
    [layer.fontFamily],
  );

  const applyFontChange = async (
    cssStack: string,
    familyName: string,
    nextWeight?: number,
    nextStyle?: 'normal' | 'italic',
  ) => {
    const w = nextWeight ?? layer.fontWeight ?? 400;
    const st = nextStyle ?? layer.fontStyle ?? 'normal';
    onUpdateLayer(layer.id, {
      fontFamily: cssStack,
      ...(nextWeight !== undefined ? { fontWeight: nextWeight } : {}),
      ...(nextStyle !== undefined ? { fontStyle: nextStyle } : {}),
    });
    await ensureFontLoaded(familyName, w);
    if (typeof document !== 'undefined' && 'fonts' in document) {
      try {
        await document.fonts.load(`${st === 'italic' ? 'italic ' : ''}${w} 32px "${familyName}"`);
      } catch {
        // non-blocking font face load
      }
    }
    setFontsLoadedTick((t) => t + 1);
  };

  const isAllUpper =
    Boolean(layer.text) &&
    layer.text === layer.text!.toUpperCase() &&
    layer.text !== layer.text!.toLowerCase();

  const toggleUppercase = () => {
    const current = layer.text ?? '';
    if (!current) return;
    const nextText = isAllUpper
      ? current
          .toLowerCase()
          .replace(/(^|[\s•·—-])([a-zÀ-öø-ÿ])/g, (_m, p1: string, p2: string) => `${p1}${p2.toUpperCase()}`)
      : current.toUpperCase();
    onUpdateLayer(layer.id, { text: nextText });
  };

  const activeFontSize = Math.max(8, Math.round(layer.fontSize ?? 48));
  const activeLetterSpacing = Number((layer.letterSpacing ?? 0).toFixed(1));
  const trackingEm = (activeLetterSpacing / activeFontSize).toFixed(2);
  const activeLineHeight = Number((layer.lineHeight ?? 1.18).toFixed(2));
  const activeOpacityPct = Math.round((layer.opacity ?? 1) * 100);
  const activeFill = layer.fill && layer.fill !== 'transparent' ? layer.fill : '#1f3a2e';

  return (
    <aside
      id="design-right-context-inspector"
      className="cnv-smart-inspector cnv-ctx-inspector"
      aria-label={isText ? 'Font and Text Style Inspector' : 'Icon and Mark Inspector'}
      data-context-mode={isText ? 'text' : 'icon'}
      data-fonts-tick={fontsLoadedTick}
    >
      <div className="cnv-si-head">
        <div className="cnv-si-title-wrap">
          <span className="cnv-si-badge">
            {isText ? <Type size={11} /> : <Shapes size={11} />}
            {isText ? 'Font & Text Style' : isLogoMark ? 'Icon & Logo Mark' : 'Shape Style'}
          </span>
          <h3 className="cnv-si-title">
            {isText ? activeFontFamily : layer.name || 'Element'}
          </h3>
          {isText && (
            <div className="cnv-ctx-subtitle" data-testid="ctx-active-font-label">
              {activeFontFamily} · {formatWeightLabel(layer.fontWeight, layer.fontStyle)}
            </div>
          )}
        </div>
        <button
          type="button"
          className="cnv-icon-btn"
          onClick={onClose}
          title="Close Inspector"
          aria-label="Close Inspector"
        >
          <X size={14} />
        </button>
      </div>

      {hasQuickFill && (
        <div className="cnv-ctx-mode-tabs" role="tablist" aria-label="Right inspector mode">
          <button
            type="button"
            role="tab"
            aria-selected="true"
            className="cnv-ctx-mode-tab active"
          >
            {isText ? <Type size={12} /> : <Shapes size={12} />}
            <span>{isText ? 'Text Style' : 'Icon Style'}</span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected="false"
            className="cnv-ctx-mode-tab"
            onClick={onSwitchToQuickFill}
          >
            <Sparkles size={12} />
            <span>Quick Fill</span>
          </button>
        </div>
      )}

      <div className="cnv-si-scroll">
        {/* ==================== TEXT CONTEXT INSPECTOR ==================== */}
        {isText && (
          <>
            <section className="cnv-si-section" data-testid="ctx-font-picker-section">
              <div className="cnv-si-sec-head">
                <span>Font Family</span>
                <span className="cnv-ctx-meta">{activeFontFamily}</span>
              </div>

              <div style={{ marginBottom: 8 }}>
                <GoogleFontPicker
                  id="ctx-google-font-picker"
                  value={layer.fontFamily ?? CURATED_STUDIO_FONTS[0].cssStack}
                  weight={layer.fontWeight ?? 400}
                  variant="field"
                  ariaLabel="Search Google Fonts"
                  onChange={(cssStack, entry) => {
                    void applyFontChange(cssStack, entry.family);
                  }}
                />
              </div>

              <div
                className="cnv-ctx-font-list"
                role="listbox"
                aria-label="Curated studio fonts"
              >
                {CURATED_STUDIO_FONTS.map((f) => {
                  const isActive =
                    activeFontFamily.toLowerCase() === f.family.toLowerCase();
                  return (
                    <button
                      key={f.family}
                      type="button"
                      role="option"
                      aria-selected={isActive}
                      className={`cnv-ctx-font-row${isActive ? ' active' : ''}`}
                      onMouseEnter={() => {
                        void ensureFontLoaded(f.family, layer.fontWeight ?? 400);
                      }}
                      onClick={() => {
                        void applyFontChange(f.cssStack, f.family);
                      }}
                    >
                      <span
                        className="cnv-ctx-font-sample"
                        style={{ fontFamily: f.cssStack }}
                      >
                        {f.family}
                      </span>
                      <span className="cnv-ctx-font-tag">{f.tag}</span>
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="cnv-si-section">
              <div className="cnv-si-sec-head">
                <span>Weight &amp; Style</span>
              </div>
              <div className="cnv-ctx-pill-grid">
                {WEIGHT_OPTIONS.map((w) => {
                  const active = (layer.fontWeight ?? 400) === w.value;
                  return (
                    <button
                      key={w.value}
                      type="button"
                      className={`cnv-qf-cat-pill${active ? ' active' : ''}`}
                      onClick={() => {
                        void applyFontChange(
                          layer.fontFamily ?? CURATED_STUDIO_FONTS[0].cssStack,
                          activeFontFamily,
                          w.value,
                        );
                      }}
                    >
                      {w.label}
                    </button>
                  );
                })}
              </div>

              <div className="cnv-ctx-toolbar-row" style={{ marginTop: 8 }}>
                <button
                  type="button"
                  className={`cnv-ctx-tool-btn${layer.fontStyle === 'italic' ? ' active' : ''}`}
                  title="Italic"
                  aria-label="Toggle italic"
                  onClick={() => {
                    const nextStyle = layer.fontStyle === 'italic' ? 'normal' : 'italic';
                    void applyFontChange(
                      layer.fontFamily ?? CURATED_STUDIO_FONTS[0].cssStack,
                      activeFontFamily,
                      layer.fontWeight ?? 400,
                      nextStyle,
                    );
                  }}
                >
                  <Italic size={13} />
                </button>
                <button
                  type="button"
                  className={`cnv-ctx-tool-btn${layer.textDecoration === 'underline' ? ' active' : ''}`}
                  title="Underline"
                  aria-label="Toggle underline"
                  onClick={() =>
                    onUpdateLayer(layer.id, {
                      textDecoration:
                        layer.textDecoration === 'underline' ? 'none' : 'underline',
                    })
                  }
                >
                  <Underline size={13} />
                </button>
                <button
                  type="button"
                  className={`cnv-ctx-tool-btn${isAllUpper ? ' active' : ''}`}
                  title="Toggle Uppercase"
                  aria-label="Toggle uppercase"
                  onClick={toggleUppercase}
                >
                  <CaseUpper size={14} />
                </button>
                <span className="cnv-ctx-sep" />
                {(['left', 'center', 'right'] as const).map((align) => {
                  const Icon =
                    align === 'left'
                      ? AlignLeft
                      : align === 'center'
                        ? AlignCenter
                        : AlignRight;
                  return (
                    <button
                      key={align}
                      type="button"
                      className={`cnv-ctx-tool-btn${(layer.textAlign ?? 'left') === align ? ' active' : ''}`}
                      title={`Align ${align}`}
                      aria-label={`Align ${align}`}
                      onClick={() => onUpdateLayer(layer.id, { textAlign: align })}
                    >
                      <Icon size={13} />
                    </button>
                  );
                })}
              </div>
            </section>

            <section className="cnv-si-section">
              <div className="cnv-si-sec-head">
                <span>Size &amp; Spacing</span>
              </div>

              <div className="cnv-ctx-slider-row">
                <label className="cnv-si-label" htmlFor="ctx-font-size">
                  Font Size
                </label>
                <span className="cnv-ctx-val">{activeFontSize}px</span>
              </div>
              <input
                id="ctx-font-size"
                type="range"
                min={10}
                max={200}
                value={activeFontSize}
                onChange={(e) =>
                  onUpdateLayer(layer.id, { fontSize: Number(e.target.value) })
                }
              />

              <div className="cnv-ctx-slider-row" style={{ marginTop: 8 }}>
                <label className="cnv-si-label" htmlFor="ctx-letter-spacing">
                  Tracking
                </label>
                <span className="cnv-ctx-val">
                  {activeLetterSpacing}px ({trackingEm}em)
                </span>
              </div>
              <input
                id="ctx-letter-spacing"
                type="range"
                min={-2}
                max={24}
                step={0.2}
                value={activeLetterSpacing}
                onChange={(e) =>
                  onUpdateLayer(layer.id, { letterSpacing: Number(e.target.value) })
                }
              />

              <div className="cnv-ctx-slider-row" style={{ marginTop: 8 }}>
                <label className="cnv-si-label" htmlFor="ctx-line-height">
                  Line Height
                </label>
                <span className="cnv-ctx-val">{activeLineHeight}</span>
              </div>
              <input
                id="ctx-line-height"
                type="range"
                min={0.85}
                max={2.2}
                step={0.02}
                value={activeLineHeight}
                onChange={(e) =>
                  onUpdateLayer(layer.id, { lineHeight: Number(e.target.value) })
                }
              />
            </section>

            <section className="cnv-si-section">
              <div className="cnv-si-sec-head">
                <span>Text Color</span>
                <Palette size={12} />
              </div>
              <div className="cnv-qf-swatch-row">
                {QUICK_COLOR_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    className={`cnv-qf-swatch${(layer.color || '').toLowerCase() === hex ? ' active' : ''}`}
                    style={{ background: hex }}
                    title={hex}
                    onClick={() => onUpdateLayer(layer.id, { color: hex })}
                  />
                ))}
                <label className="cnv-ctx-color-picker" title="Custom color">
                  <input
                    type="color"
                    value={layer.color || '#0f172a'}
                    onChange={(e) => onUpdateLayer(layer.id, { color: e.target.value })}
                  />
                </label>
              </div>
            </section>
          </>
        )}

        {/* ==================== ICON / LOGO MARK CONTEXT INSPECTOR ==================== */}
        {isIconOrShape && (
          <>
            {isLogoMark && onSwapLogoMark && (
              <section className="cnv-si-section" data-testid="ctx-swap-mark-section">
                <div className="cnv-si-sec-head">
                  <span>Swap Mark</span>
                  <Shapes size={12} />
                </div>
                <div className="cnv-qf-mark-cats" role="tablist" aria-label="Logo mark categories">
                  {LOGO_MARK_CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      role="tab"
                      aria-selected={activeMarkCategory === cat}
                      title={cat}
                      className={`cnv-qf-cat-pill${activeMarkCategory === cat ? ' active' : ''}`}
                      onClick={() => setActiveMarkCategory(cat)}
                    >
                      {MARK_CATEGORY_SHORT_LABELS[cat]}
                    </button>
                  ))}
                </div>
                {marksLoading && !marksManifest ? (
                  <div className="cnv-qf-mark-status">Loading 44 vector marks…</div>
                ) : !marksManifest ? (
                  <div className="cnv-qf-mark-status">Unable to load R2 logo marks.</div>
                ) : (
                  <div className="cnv-qf-mark-grid">
                    {marksManifest.marks
                      .filter((m) => m.category === activeMarkCategory)
                      .map((mark) => {
                        const isActive = layer.logoMarkId === mark.id;
                        const isBusy = swappingMarkId === mark.id;
                        return (
                          <button
                            key={mark.id}
                            type="button"
                            className={`cnv-qf-mark-btn${isActive ? ' active' : ''}`}
                            title={mark.name}
                            aria-label={`Swap logo mark to ${mark.name}`}
                            disabled={isBusy}
                            onClick={() => {
                              setSwappingMarkId(mark.id);
                              Promise.resolve(onSwapLogoMark(mark)).finally(() => {
                                setSwappingMarkId((cur) => (cur === mark.id ? null : cur));
                              });
                            }}
                          >
                            <LogoMarkPreview url={mark.url} name={mark.name} />
                            <span className="cnv-qf-mark-label">{mark.name}</span>
                          </button>
                        );
                      })}
                  </div>
                )}
              </section>
            )}

            <section className="cnv-si-section">
              <div className="cnv-si-sec-head">
                <span>Color Fill</span>
                <Palette size={12} />
              </div>
              <div className="cnv-qf-swatch-row">
                {QUICK_COLOR_SWATCHES.map((hex) => (
                  <button
                    key={hex}
                    type="button"
                    className={`cnv-qf-swatch${activeFill.toLowerCase() === hex ? ' active' : ''}`}
                    style={{ background: hex }}
                    title={hex}
                    onClick={() => onUpdateLayer(layer.id, { fill: hex })}
                  />
                ))}
                <label className="cnv-ctx-color-picker" title="Custom fill color">
                  <input
                    type="color"
                    value={activeFill}
                    onChange={(e) => onUpdateLayer(layer.id, { fill: e.target.value })}
                  />
                </label>
              </div>
            </section>

            <section className="cnv-si-section">
              <div className="cnv-si-sec-head">
                <span>Appearance</span>
              </div>

              <div className="cnv-ctx-slider-row">
                <label className="cnv-si-label" htmlFor="ctx-icon-opacity">
                  Opacity
                </label>
                <span className="cnv-ctx-val">{activeOpacityPct}%</span>
              </div>
              <input
                id="ctx-icon-opacity"
                type="range"
                min={5}
                max={100}
                value={activeOpacityPct}
                onChange={(e) =>
                  onUpdateLayer(layer.id, { opacity: Number(e.target.value) / 100 })
                }
              />

              <label className="cnv-qf-toggle-row" style={{ marginTop: 10 }}>
                <input
                  type="checkbox"
                  checked={Boolean(layer.shadow?.enabled)}
                  onChange={(e) =>
                    onUpdateLayer(layer.id, {
                      shadow: {
                        enabled: e.target.checked,
                        color: layer.shadow?.color ?? 'rgba(15,23,42,0.28)',
                        blur: layer.shadow?.blur ?? 14,
                        offsetX: layer.shadow?.offsetX ?? 0,
                        offsetY: layer.shadow?.offsetY ?? 6,
                      },
                    })
                  }
                />
                <span>Drop Shadow</span>
              </label>

              {layer.shadow?.enabled && (
                <>
                  <div className="cnv-ctx-slider-row" style={{ marginTop: 6 }}>
                    <span className="cnv-si-label" style={{ margin: 0 }}>
                      Shadow Blur
                    </span>
                    <span className="cnv-ctx-val">{Math.round(layer.shadow.blur)}px</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={48}
                    value={Math.round(layer.shadow.blur)}
                    onChange={(e) =>
                      onUpdateLayer(layer.id, {
                        shadow: {
                          ...layer.shadow!,
                          blur: Number(e.target.value),
                        },
                      })
                    }
                  />
                </>
              )}
            </section>

            <section className="cnv-si-section">
              <div className="cnv-si-sec-head">
                <span>Size &amp; Transform</span>
              </div>
              <div className="cnv-ctx-dim-grid">
                <div>
                  <label className="cnv-si-label" htmlFor="ctx-icon-w">
                    Width
                  </label>
                  <input
                    id="ctx-icon-w"
                    type="number"
                    className="cnv-si-input"
                    min={8}
                    max={2000}
                    value={Math.round(layer.w)}
                    onChange={(e) => {
                      const nextW = Math.max(8, Number(e.target.value) || 8);
                      onUpdateLayer(layer.id, { w: nextW });
                    }}
                  />
                </div>
                <div>
                  <label className="cnv-si-label" htmlFor="ctx-icon-h">
                    Height
                  </label>
                  <input
                    id="ctx-icon-h"
                    type="number"
                    className="cnv-si-input"
                    min={1}
                    max={2000}
                    value={Math.round(layer.h)}
                    onChange={(e) => {
                      const nextH = Math.max(1, Number(e.target.value) || 1);
                      onUpdateLayer(layer.id, { h: nextH });
                    }}
                  />
                </div>
              </div>

              <div className="cnv-ctx-toolbar-row" style={{ marginTop: 8 }}>
                <button
                  type="button"
                  className={`cnv-ctx-tool-btn${layer.flipH ? ' active' : ''}`}
                  title="Flip horizontal"
                  aria-label="Flip horizontal"
                  onClick={() => onUpdateLayer(layer.id, { flipH: !layer.flipH })}
                >
                  <FlipHorizontal2 size={13} />
                </button>
                <button
                  type="button"
                  className={`cnv-ctx-tool-btn${layer.flipV ? ' active' : ''}`}
                  title="Flip vertical"
                  aria-label="Flip vertical"
                  onClick={() => onUpdateLayer(layer.id, { flipV: !layer.flipV })}
                >
                  <FlipVertical2 size={13} />
                </button>
                <button
                  type="button"
                  className="cnv-ctx-tool-btn"
                  title="Rotate -90°"
                  aria-label="Rotate counter-clockwise 90 degrees"
                  onClick={() =>
                    onUpdateLayer(layer.id, { rotation: ((layer.rotation ?? 0) - 90 + 360) % 360 })
                  }
                >
                  <RotateCcw size={13} />
                </button>
                <button
                  type="button"
                  className="cnv-ctx-tool-btn"
                  title="Rotate +90°"
                  aria-label="Rotate clockwise 90 degrees"
                  onClick={() =>
                    onUpdateLayer(layer.id, { rotation: ((layer.rotation ?? 0) + 90) % 360 })
                  }
                >
                  <RotateCw size={13} />
                </button>
              </div>
            </section>

            <section className="cnv-si-section">
              <div className="cnv-si-sec-head">
                <span>Position &amp; Order</span>
              </div>
              <div className="cnv-ctx-toolbar-row">
                <button
                  type="button"
                  className="cnv-ctx-tool-btn"
                  title="Align Left"
                  onClick={() => onAlign('left')}
                >
                  <AlignHorizontalJustifyStart size={13} />
                </button>
                <button
                  type="button"
                  className="cnv-ctx-tool-btn"
                  title="Align Center Horizontally"
                  onClick={() => onAlign('centerX')}
                >
                  <AlignHorizontalJustifyCenter size={13} />
                </button>
                <button
                  type="button"
                  className="cnv-ctx-tool-btn"
                  title="Align Right"
                  onClick={() => onAlign('right')}
                >
                  <AlignHorizontalJustifyEnd size={13} />
                </button>
                <button
                  type="button"
                  className="cnv-ctx-tool-btn"
                  title="Align Top"
                  onClick={() => onAlign('top')}
                >
                  <AlignVerticalJustifyStart size={13} />
                </button>
                <button
                  type="button"
                  className="cnv-ctx-tool-btn"
                  title="Align Center Vertically"
                  onClick={() => onAlign('centerY')}
                >
                  <AlignVerticalJustifyCenter size={13} />
                </button>
                <button
                  type="button"
                  className="cnv-ctx-tool-btn"
                  title="Align Bottom"
                  onClick={() => onAlign('bottom')}
                >
                  <AlignVerticalJustifyEnd size={13} />
                </button>
              </div>
              <div className="cnv-ctx-toolbar-row" style={{ marginTop: 6 }}>
                <button
                  type="button"
                  className="cnv-qf-cat-pill"
                  style={{ flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}
                  onClick={() => onReorder('up')}
                >
                  <ArrowUp size={11} />
                  <span>Forward</span>
                </button>
                <button
                  type="button"
                  className="cnv-qf-cat-pill"
                  style={{ flex: 1, display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}
                  onClick={() => onReorder('down')}
                >
                  <ArrowDown size={11} />
                  <span>Backward</span>
                </button>
              </div>
            </section>
          </>
        )}
      </div>
    </aside>
  );
}
