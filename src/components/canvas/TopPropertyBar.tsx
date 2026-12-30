import { useRef, useState } from 'react';
import {
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignHorizontalJustifyStart,
  AlignHorizontalJustifyCenter,
  AlignHorizontalJustifyEnd,
  AlignVerticalJustifyStart,
  AlignVerticalJustifyCenter,
  AlignVerticalJustifyEnd,
  Bold,
  CaseUpper,
  ChevronDown,
  Italic,
  Underline,
  ArrowUp,
  ArrowDown,
  Lock,
  Unlock,
  Link2,
  Unlink2,
  Copy,
  Trash2,
  Group,
  Ungroup,
  FlipHorizontal2,
  FlipVertical2,
  RotateCcw,
  RotateCw,
  Shapes,
  SlidersHorizontal,
  Sparkles,
  Grid,
  Minus,
  Plus,
  ImagePlus,
  Film,
  Volume2,
  VolumeX,
  Repeat,
  Palette,
} from 'lucide-react';
import {
  DEFAULT_FILTERS,
  DEFAULT_SHADOW,
  type CanvasLayer,
  type ImageFit,
  type InterlockingMonogramConfig,
  type LayerAnimationType,
  type PageBackground,
} from './types';
import { extractPrimaryFontFamily } from '../../utils/fontLibrary';
import { renderEditableLetterMarkSvg } from '../../utils/logoMarksLibrary';

export type AlignEdge = 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom';

interface TopPropertyBarProps {
  selectedLayers: CanvasLayer[];
  background: PageBackground;
  brandFonts?: { heading?: string; body?: string };
  showCheckerboard: boolean;
  onToggleCheckerboard: () => void;
  onUpdateBackground: (patch: Partial<PageBackground>) => void;
  onOpenBackgroundTab: () => void;
  onOpenFontsBrowser?: () => void;
  onOpenSwapMarkBrowser?: () => void;
  onUpdateSelected: (patch: Partial<CanvasLayer>) => void;
  onUpdateInterlockingMonogram?: (
    layerId: string,
    patch: Partial<InterlockingMonogramConfig>,
  ) => void;
  onReplaceSelectedImage: (file: File) => void;
  onReplaceSelectedVideo?: (file: File) => void;
  onAlign: (edge: AlignEdge) => void;
  onReorder: (dir: 'up' | 'down') => void;
  onToggleLock: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onGroup: () => void;
  onUngroup: () => void;
}

type OpenPopover = null | 'text-fx' | 'spacing' | 'shape-fx' | 'img-filters' | 'position';

export function TopPropertyBar({
  selectedLayers,
  background,
  showCheckerboard,
  onToggleCheckerboard,
  onUpdateBackground,
  onOpenBackgroundTab,
  onOpenFontsBrowser,
  onOpenSwapMarkBrowser,
  onUpdateSelected,
  onUpdateInterlockingMonogram,
  onReplaceSelectedImage,
  onReplaceSelectedVideo,
  onAlign,
  onReorder,
  onToggleLock,
  onDuplicate,
  onDelete,
  onGroup,
  onUngroup,
}: TopPropertyBarProps) {
  const [popover, setPopover] = useState<OpenPopover>(null);
  const [aspectLocked, setAspectLocked] = useState(true);
  const replaceImgRef = useRef<HTMLInputElement>(null);
  const replaceVideoRef = useRef<HTMLInputElement>(null);

  const togglePopover = (next: OpenPopover) => {
    setPopover((prev) => (prev === next ? null : next));
  };

  const single = selectedLayers.length === 1 ? selectedLayers[0] : null;
  const anyLocked = selectedLayers.some((l) => l.locked);
  const canGroup = selectedLayers.length >= 2;
  const canUngroup = selectedLayers.some((l) => Boolean(l.groupId));

  return (
    <div className="cnv-propbar" role="toolbar" aria-label="Contextual properties">
      <div className="cnv-propbar-left">
        {/* NOTHING SELECTED: Design background color / gradient picker */}
        {selectedLayers.length === 0 && (
          <>
            <label className="cnv-prop-color" title="Design background color">
              <span
                className="cnv-color-dot"
                style={{
                  background:
                    background.mode === 'transparent'
                      ? 'repeating-conic-gradient(#cbd5e1 0% 25%, #ffffff 0% 50%) 50% / 6px 6px'
                      : background.mode === 'solid'
                        ? background.colorA
                        : `linear-gradient(${background.angle}deg, ${background.colorA}, ${background.colorB})`,
                }}
              />
              <span className="cnv-prop-mini-lbl">Background Color</span>
              <input
                id="canvas-prop-bg-color"
                type="color"
                value={background.colorA}
                onChange={(e) =>
                  onUpdateBackground({
                    mode: background.mode === 'transparent' ? 'solid' : background.mode,
                    colorA: e.target.value,
                  })
                }
                aria-label="Design background color"
              />
            </label>

            {background.mode !== 'solid' && background.mode !== 'transparent' && (
              <label className="cnv-prop-color" title="Gradient end color">
                <span
                  className="cnv-color-dot"
                  style={{ background: background.colorB }}
                />
                <span className="cnv-prop-mini-lbl">End</span>
                <input
                  type="color"
                  value={background.colorB}
                  onChange={(e) => onUpdateBackground({ colorB: e.target.value })}
                  aria-label="Background gradient end color"
                />
              </label>
            )}

            <button
              id="canvas-prop-bg-panel-btn"
              type="button"
              className="cnv-prop-btn"
              onClick={onOpenBackgroundTab}
              title="Open gradients and textures"
            >
              <Palette size={13} />
              <span>Gradients & Textures</span>
            </button>

            <span className="cnv-prop-sep" />

            <button
              id="canvas-checkerboard-toggle"
              type="button"
              className={`cnv-prop-btn ${showCheckerboard ? 'active' : ''}`}
              onClick={onToggleCheckerboard}
              title="Toggle transparency checkerboard"
            >
              <Grid size={13} />
              <span>Transparency</span>
            </button>
          </>
        )}

        {/* MULTI-SELECTION SUMMARY */}
        {selectedLayers.length > 1 && (
          <div className="cnv-multi-badge">
            <span>{selectedLayers.length} elements selected</span>
            <label className="cnv-prop-inline-slider" title="Opacity">
              <span>Opacity</span>
              <input
                type="range"
                min={0.05}
                max={1}
                step={0.05}
                value={selectedLayers[0].opacity}
                onChange={(e) => onUpdateSelected({ opacity: Number(e.target.value) })}
              />
              <span className="mono">{Math.round(selectedLayers[0].opacity * 100)}%</span>
            </label>
          </div>
        )}

        {/* TEXT SELECTED */}
        {single && single.kind === 'text' && (() => {
          const activeFontName =
            extractPrimaryFontFamily(single.fontFamily || 'Inter') || 'Inter';
          const activeFontSize = Math.max(8, Math.round(single.fontSize ?? 48));
          const activeLetterSpacing = Number((single.letterSpacing ?? 0).toFixed(1));
          const trackingEm = (activeLetterSpacing / activeFontSize).toFixed(2);
          const isAllUpper =
            Boolean(single.text) &&
            single.text === single.text!.toUpperCase() &&
            single.text !== single.text!.toLowerCase();

          return (
            <>
              {/* Font Name Pill — displays active font in its own typeface, opens Right Fonts Browser */}
              <button
                id="canvas-font-family-select"
                type="button"
                className="cnv-font-pill-btn"
                title="Browse all Google Fonts"
                aria-label={`Font family: ${activeFontName}. Click to browse fonts`}
                onClick={() => onOpenFontsBrowser?.()}
              >
                <span
                  className="cnv-font-pill-label"
                  style={{ fontFamily: single.fontFamily || '"Inter", sans-serif' }}
                >
                  {activeFontName}
                </span>
                <ChevronDown size={12} className="cnv-font-pill-caret" />
              </button>

              <select
                id="canvas-layer-animation-select"
                className="cnv-prop-select"
                style={{ maxWidth: 112 }}
                aria-label="Layer motion animation"
                title="Motion preset for MP4 export"
                value={single.animation?.type ?? 'none'}
                onChange={(e) => {
                  const type = e.target.value as LayerAnimationType;
                  onUpdateSelected({
                    animation:
                      type === 'none'
                        ? undefined
                        : {
                            type,
                            durationSec: single.animation?.durationSec ?? 1.0,
                            delaySec: single.animation?.delaySec ?? 0.2,
                            direction: type === 'slide' ? 'up' : undefined,
                          },
                  });
                }}
              >
                <option value="none">Motion: None</option>
                <option value="fade">Fade In</option>
                <option value="slide">Slide Up</option>
                <option value="zoom">Zoom Pop</option>
                <option value="typewriter">Typewriter</option>
                <option value="ken-burns">Ken Burns</option>
              </select>

              {/* Font Size stepper + Combined Font Size & Spacing Popover */}
              <div className="cnv-popover-anchor">
                <div className="cnv-stepper">
                  <button
                    type="button"
                    className="cnv-stepper-btn"
                    onClick={() =>
                      onUpdateSelected({ fontSize: Math.max(8, activeFontSize - 2) })
                    }
                    aria-label="Decrease font size"
                  >
                    <Minus size={11} />
                  </button>
                  <input
                    id="canvas-font-size-input"
                    type="number"
                    min={8}
                    max={600}
                    className="cnv-stepper-input mono"
                    value={activeFontSize}
                    onClick={() => setPopover('spacing')}
                    onChange={(e) => {
                      const v = Number(e.target.value);
                      if (Number.isFinite(v) && v >= 8 && v <= 600) {
                        onUpdateSelected({ fontSize: v });
                      }
                    }}
                    title="Click to adjust Font Size, Letter Spacing & Line Height"
                    aria-label="Font size"
                  />
                  <button
                    type="button"
                    className="cnv-stepper-btn"
                    onClick={() =>
                      onUpdateSelected({ fontSize: Math.min(600, activeFontSize + 2) })
                    }
                    aria-label="Increase font size"
                  >
                    <Plus size={11} />
                  </button>
                </div>

                {popover === 'spacing' && (
                  <div
                    id="canvas-size-spacing-popover"
                    data-testid="size-spacing-popover"
                    className="cnv-popover-card wide"
                    onPointerDown={(e) => e.stopPropagation()}
                  >
                    <label className="cnv-slider-row">
                      <div className="cnv-slider-head">
                        <span>Font Size</span>
                        <span className="mono">{activeFontSize}px</span>
                      </div>
                      <input
                        id="canvas-popover-font-size"
                        type="range"
                        min={8}
                        max={320}
                        step={1}
                        value={Math.min(320, activeFontSize)}
                        onChange={(e) =>
                          onUpdateSelected({ fontSize: Number(e.target.value) })
                        }
                      />
                    </label>
                    <label className="cnv-slider-row">
                      <div className="cnv-slider-head">
                        <span>Letter Spacing (Tracking)</span>
                        <span className="mono">
                          {activeLetterSpacing}px · {trackingEm}em
                        </span>
                      </div>
                      <input
                        id="canvas-popover-letter-spacing"
                        type="range"
                        min={-12}
                        max={40}
                        step={0.5}
                        value={activeLetterSpacing}
                        onChange={(e) =>
                          onUpdateSelected({ letterSpacing: Number(e.target.value) })
                        }
                      />
                    </label>
                    <label className="cnv-slider-row">
                      <div className="cnv-slider-head">
                        <span>Line Height</span>
                        <span className="mono">{(single.lineHeight ?? 1.18).toFixed(2)}</span>
                      </div>
                      <input
                        id="canvas-popover-line-height"
                        type="range"
                        min={0.85}
                        max={2.4}
                        step={0.05}
                        value={single.lineHeight ?? 1.18}
                        onChange={(e) =>
                          onUpdateSelected({ lineHeight: Number(e.target.value) })
                        }
                      />
                    </label>
                    <label className="cnv-slider-row">
                      <div className="cnv-slider-head">
                        <span>Opacity</span>
                        <span className="mono">{Math.round(single.opacity * 100)}%</span>
                      </div>
                      <input
                        type="range"
                        min={0.05}
                        max={1}
                        step={0.05}
                        value={single.opacity}
                        onChange={(e) =>
                          onUpdateSelected({ opacity: Number(e.target.value) })
                        }
                      />
                    </label>
                  </div>
                )}
              </div>

              <label className="cnv-prop-color" title="Text color">
                <span
                  className="cnv-color-dot"
                  style={{ background: single.color ?? '#0f172a' }}
                />
                <input
                  id="canvas-text-color-input"
                  type="color"
                  value={single.color ?? '#0f172a'}
                  onChange={(e) => onUpdateSelected({ color: e.target.value })}
                  aria-label="Text color"
                />
              </label>

              <span className="cnv-prop-sep" />

              <button
                id="canvas-text-bold-btn"
                type="button"
                className={`cnv-prop-icon ${(single.fontWeight ?? 700) >= 700 ? 'active' : ''}`}
                title="Bold"
                onClick={() =>
                  onUpdateSelected({
                    fontWeight: (single.fontWeight ?? 700) >= 700 ? 400 : 700,
                  })
                }
              >
                <Bold size={14} />
              </button>
              <button
                id="canvas-text-italic-btn"
                type="button"
                className={`cnv-prop-icon ${single.fontStyle === 'italic' ? 'active' : ''}`}
                title="Italic"
                onClick={() =>
                  onUpdateSelected({
                    fontStyle: single.fontStyle === 'italic' ? 'normal' : 'italic',
                  })
                }
              >
                <Italic size={14} />
              </button>
              <button
                id="canvas-text-underline-btn"
                type="button"
                className={`cnv-prop-icon ${single.textDecoration === 'underline' ? 'active' : ''}`}
                title="Underline"
                onClick={() =>
                  onUpdateSelected({
                    textDecoration:
                      single.textDecoration === 'underline' ? 'none' : 'underline',
                  })
                }
              >
                <Underline size={14} />
              </button>
              <button
                id="canvas-text-uppercase-btn"
                type="button"
                className={`cnv-prop-icon ${isAllUpper ? 'active' : ''}`}
                title="Toggle Uppercase"
                onClick={() => {
                  const current = single.text ?? '';
                  if (!current) return;
                  const nextText = isAllUpper
                    ? current
                        .toLowerCase()
                        .replace(
                          /(^|[\s•·—-])([a-zÀ-öø-ÿ])/g,
                          (_m, p1: string, p2: string) => `${p1}${p2.toUpperCase()}`,
                        )
                    : current.toUpperCase();
                  onUpdateSelected({ text: nextText });
                }}
              >
                <CaseUpper size={14} />
              </button>

              <span className="cnv-prop-sep" />

              {(
                [
                  ['left', AlignLeft, 'Align left'],
                  ['center', AlignCenter, 'Align center'],
                  ['right', AlignRight, 'Align right'],
                ] as const
              ).map(([align, Icon, title]) => (
                <button
                  key={align}
                  type="button"
                  className={`cnv-prop-icon ${(single.textAlign ?? 'left') === align ? 'active' : ''}`}
                  title={title}
                  onClick={() => onUpdateSelected({ textAlign: align })}
                >
                  <Icon size={14} />
                </button>
              ))}

              <button
                id="canvas-text-rtl-btn"
                type="button"
                className={`rtl-dir-toggle-btn ${single.textDirection === 'rtl' ? 'active' : ''}`}
                title={
                  single.textDirection === 'rtl'
                    ? 'Right-to-Left active (click for Auto)'
                    : 'Text direction: Auto (click for RTL / Arabic)'
                }
                aria-pressed={single.textDirection === 'rtl'}
                onClick={() => {
                  const nextRtl = single.textDirection !== 'rtl';
                  onUpdateSelected({
                    textDirection: nextRtl ? 'rtl' : 'auto',
                    ...(nextRtl && (!single.textAlign || single.textAlign === 'left')
                      ? { textAlign: 'right' }
                      : !nextRtl && single.textAlign === 'right'
                        ? { textAlign: 'left' }
                        : {}),
                  });
                }}
              >
                RTL
              </button>

              <span className="cnv-prop-sep" />

              <button
                id="canvas-text-spacing-btn"
                type="button"
                className={`cnv-prop-btn ${popover === 'spacing' ? 'active' : ''}`}
                onClick={() => togglePopover('spacing')}
                title="Font Size, Letter Spacing & Line Height"
              >
                Spacing
              </button>

            <div className="cnv-popover-anchor">
              <button
                id="canvas-text-effects-btn"
                type="button"
                className={`cnv-prop-btn ${popover === 'text-fx' || single.textBgEnabled || single.shadow?.enabled || (single.textOutlineWidth ?? 0) > 0 ? 'active' : ''}`}
                onClick={() => togglePopover('text-fx')}
              >
                <Sparkles size={13} />
                <span>Effects</span>
              </button>
              {popover === 'text-fx' && (
                <div className="cnv-popover-card wide" onPointerDown={(e) => e.stopPropagation()}>
                  <div className="cnv-pop-section">
                    <label className="cnv-pop-check">
                      <input
                        type="checkbox"
                        checked={Boolean(single.textBgEnabled)}
                        onChange={(e) =>
                          onUpdateSelected({
                            textBgEnabled: e.target.checked,
                            textBgColor: single.textBgColor ?? '#2563eb',
                            textBgRadius: single.textBgRadius ?? 16,
                          })
                        }
                      />
                      <span>Background Pill</span>
                    </label>
                    {single.textBgEnabled && (
                      <div className="cnv-pop-row">
                        <input
                          type="color"
                          value={single.textBgColor ?? '#2563eb'}
                          onChange={(e) => onUpdateSelected({ textBgColor: e.target.value })}
                        />
                        <label className="cnv-slider-row" style={{ flex: 1 }}>
                          <div className="cnv-slider-head">
                            <span>Radius</span>
                            <span className="mono">{single.textBgRadius ?? 16}px</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={999}
                            value={single.textBgRadius ?? 16}
                            onChange={(e) =>
                              onUpdateSelected({ textBgRadius: Number(e.target.value) })
                            }
                          />
                        </label>
                      </div>
                    )}
                  </div>

                  <div className="cnv-pop-section">
                    <label className="cnv-pop-check">
                      <input
                        type="checkbox"
                        checked={Boolean(single.shadow?.enabled)}
                        onChange={(e) =>
                          onUpdateSelected({
                            shadow: {
                              ...(single.shadow ?? DEFAULT_SHADOW),
                              enabled: e.target.checked,
                            },
                          })
                        }
                      />
                      <span>Drop Shadow</span>
                    </label>
                    {single.shadow?.enabled && (
                      <label className="cnv-slider-row">
                        <div className="cnv-slider-head">
                          <span>Blur</span>
                          <span className="mono">{single.shadow.blur}px</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={64}
                          value={single.shadow.blur}
                          onChange={(e) =>
                            onUpdateSelected({
                              shadow: { ...single.shadow!, blur: Number(e.target.value) },
                            })
                          }
                        />
                      </label>
                    )}
                  </div>

                  <div className="cnv-pop-section">
                    <div className="cnv-slider-head">
                      <span>Text Outline</span>
                      <span className="mono">{single.textOutlineWidth ?? 0}px</span>
                    </div>
                    <div className="cnv-pop-row">
                      <input
                        type="color"
                        value={single.textOutlineColor ?? '#0f172a'}
                        onChange={(e) =>
                          onUpdateSelected({ textOutlineColor: e.target.value })
                        }
                      />
                      <input
                        type="range"
                        min={0}
                        max={12}
                        step={0.5}
                        style={{ flex: 1 }}
                        value={single.textOutlineWidth ?? 0}
                        onChange={(e) =>
                          onUpdateSelected({ textOutlineWidth: Number(e.target.value) })
                        }
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </>
          );
        })()}

        {/* SHAPE / ICON / LOGO MARK SELECTED */}
        {single && single.kind === 'shape' && (() => {
          const activeFillColor =
            single.fill && single.fill !== 'transparent' ? single.fill : '#1f3a2e';
          const ratio = single.w > 0 && single.h > 0 ? single.w / single.h : 1;

          return (
            <>
              {/* Fill Color (works for R2 SVG marks, monograms, drawn strokes & shapes) */}
              <label className="cnv-prop-color" title="Fill color">
                <span
                  className="cnv-color-dot"
                  style={{
                    background:
                      single.fill === 'transparent' && !single.interlockingMonogram
                        ? 'repeating-conic-gradient(#cbd5e1 0% 25%, #fff 0% 50%) 50% / 6px 6px'
                        : activeFillColor,
                  }}
                />
                <span className="cnv-prop-mini-lbl">Color</span>
                <input
                  id="canvas-shape-fill-input"
                  type="color"
                  value={activeFillColor}
                  onChange={(e) => {
                    onUpdateSelected({ fill: e.target.value, fillEnd: undefined });
                  }}
                  aria-label="Icon or shape fill color"
                />
              </label>

              {/* Inline editable Letter input when an R2 Letter Style text-icon is selected */}
              {single.editableLetterMark && (
                <div className="cnv-prop-monogram-inputs" title="Edit letter mark text">
                  <span className="cnv-prop-mini-lbl">Letter</span>
                  <input
                    id="canvas-top-letter-mark-input"
                    type="text"
                    maxLength={3}
                    className="cnv-prop-letter-input mono"
                    style={{ width: 34 }}
                    value={single.editableLetterMark.letter}
                    aria-label="Letter mark text"
                    onChange={(e) => {
                      const val = e.target.value.toUpperCase().slice(0, 3);
                      const nextConfig = {
                        ...single.editableLetterMark!,
                        letter: val,
                      };
                      onUpdateSelected({
                        editableLetterMark: nextConfig,
                        customSvg: renderEditableLetterMarkSvg(nextConfig, single.id),
                      });
                    }}
                  />
                </div>
              )}

              {/* Inline editable Circular Seal quick controls (Arc Font pill + Divider toggle) */}
              {single.circularBadge && (
                <>
                  <button
                    id="canvas-seal-font-pill"
                    type="button"
                    className="cnv-font-pill-btn"
                    title="Browse Google Fonts for Circular Seal"
                    onClick={() => onOpenFontsBrowser?.()}
                  >
                    <span
                      className="cnv-font-pill-label"
                      style={{ fontFamily: single.circularBadge.fontFamily }}
                    >
                      {extractPrimaryFontFamily(single.circularBadge.fontFamily) || 'Cinzel'}
                    </span>
                    <ChevronDown size={12} className="cnv-font-pill-caret" />
                  </button>
                  <div className="cnv-top-divider-group" role="group" aria-label="Seal divider">
                    {(
                      [
                        ['•', '•'],
                        ['★', '★'],
                        ['none', 'None'],
                      ] as const
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        className={`cnv-top-divider-btn${single.circularBadge!.divider === val ? ' active' : ''}`}
                        title={`Divider: ${label}`}
                        onClick={() =>
                          onUpdateSelected({
                            circularBadge: {
                              ...single.circularBadge!,
                              divider: val,
                            },
                          })
                        }
                      >
                        {label}
                      </button>
                    ))}
                  </div>
                </>
              )}

              {/* Inline editable Monogram Letters when an interlocking monogram is selected */}
              {single.interlockingMonogram && (
                <div className="cnv-prop-monogram-inputs" title="Edit monogram letters">
                  <span className="cnv-prop-mini-lbl">Letters</span>
                  <input
                    id="canvas-top-monogram-first"
                    type="text"
                    maxLength={2}
                    className="cnv-prop-letter-input mono"
                    value={single.interlockingMonogram.firstLetter ?? ''}
                    aria-label="First monogram letter"
                    onChange={(e) => {
                      const val = e.target.value.toUpperCase().slice(0, 2);
                      if (onUpdateInterlockingMonogram) {
                        onUpdateInterlockingMonogram(single.id, { firstLetter: val });
                      } else {
                        onUpdateSelected({
                          interlockingMonogram: {
                            ...single.interlockingMonogram!,
                            firstLetter: val,
                          },
                        });
                      }
                    }}
                  />
                  <input
                    id="canvas-top-monogram-second"
                    type="text"
                    maxLength={2}
                    className="cnv-prop-letter-input mono"
                    value={single.interlockingMonogram.secondLetter ?? ''}
                    aria-label="Second monogram letter"
                    onChange={(e) => {
                      const val = e.target.value.toUpperCase().slice(0, 2);
                      if (onUpdateInterlockingMonogram) {
                        onUpdateInterlockingMonogram(single.id, { secondLetter: val });
                      } else {
                        onUpdateSelected({
                          interlockingMonogram: {
                            ...single.interlockingMonogram!,
                            secondLetter: val,
                          },
                        });
                      }
                    }}
                  />
                </div>
              )}

              {/* Swap Mark button — focuses right-side Swap Mark browser */}
              <button
                id="canvas-swap-mark-btn"
                type="button"
                className="cnv-prop-btn"
                onClick={() => onOpenSwapMarkBrowser?.()}
                title="Swap logo mark from R2 library"
              >
                <Shapes size={13} />
                <span>Swap Mark</span>
              </button>

              {single.shapeType !== 'custom-svg' && (
                <>
                  <label className="cnv-prop-color" title="Border color">
                    <span
                      className="cnv-color-dot"
                      style={{
                        background:
                          single.stroke && single.stroke !== 'transparent'
                            ? single.stroke
                            : '#0f172a',
                      }}
                    />
                    <span className="cnv-prop-mini-lbl">Border</span>
                    <input
                      type="color"
                      value={
                        single.stroke && single.stroke !== 'transparent'
                          ? single.stroke
                          : '#0f172a'
                      }
                      onChange={(e) =>
                        onUpdateSelected({
                          stroke: e.target.value,
                          strokeWidth: Math.max(2, single.strokeWidth ?? 2),
                        })
                      }
                      aria-label="Shape border color"
                    />
                  </label>

                  <label className="cnv-prop-inline-slider" title="Border weight">
                    <span>Weight</span>
                    <input
                      type="range"
                      min={0}
                      max={24}
                      value={single.strokeWidth ?? 0}
                      onChange={(e) => onUpdateSelected({ strokeWidth: Number(e.target.value) })}
                    />
                    <span className="mono">{single.strokeWidth ?? 0}</span>
                  </label>
                </>
              )}

              {(single.shapeType === 'rect' ||
                single.shapeType === 'frame-browser' ||
                single.shapeType === 'frame-phone' ||
                single.shapeType === 'frame-polaroid') && (
                <label className="cnv-prop-inline-slider" title="Corner radius">
                  <span>Radius</span>
                  <input
                    type="range"
                    min={0}
                    max={200}
                    value={single.radius ?? 0}
                    onChange={(e) => onUpdateSelected({ radius: Number(e.target.value) })}
                  />
                  <span className="mono">{single.radius ?? 0}</span>
                </label>
              )}

              <span className="cnv-prop-sep" />

              <label className="cnv-prop-inline-slider" title="Opacity">
                <span>Opacity</span>
                <input
                  id="canvas-shape-opacity-slider"
                  type="range"
                  min={0.05}
                  max={1}
                  step={0.05}
                  value={single.opacity}
                  onChange={(e) => onUpdateSelected({ opacity: Number(e.target.value) })}
                />
                <span className="mono">{Math.round(single.opacity * 100)}%</span>
              </label>

              <div className="cnv-popover-anchor">
                <button
                  id="canvas-shape-shadow-btn"
                  type="button"
                  className={`cnv-prop-btn ${single.shadow?.enabled || popover === 'shape-fx' ? 'active' : ''}`}
                  onClick={() => togglePopover('shape-fx')}
                >
                  <Sparkles size={13} />
                  <span>Shadow</span>
                </button>
                {popover === 'shape-fx' && (
                  <div className="cnv-popover-card wide" onPointerDown={(e) => e.stopPropagation()}>
                    <div className="cnv-shadow-presets">
                      {(
                        [
                          ['Off', { enabled: false, blur: 0, offsetX: 0, offsetY: 0, color: 'rgba(15,23,42,0.22)' }],
                          ['Soft', { enabled: true, blur: 18, offsetX: 0, offsetY: 6, color: 'rgba(15,23,42,0.20)' }],
                          ['Crisp', { enabled: true, blur: 6, offsetX: 2, offsetY: 4, color: 'rgba(15,23,42,0.32)' }],
                          ['Lifted', { enabled: true, blur: 32, offsetX: 0, offsetY: 14, color: 'rgba(15,23,42,0.28)' }],
                        ] as const
                      ).map(([label, preset]) => (
                        <button
                          key={label}
                          type="button"
                          className="cnv-seg-btn"
                          onClick={() => onUpdateSelected({ shadow: { ...preset } })}
                        >
                          {label}
                        </button>
                      ))}
                    </div>
                    <label className="cnv-pop-check" style={{ marginTop: 6 }}>
                      <input
                        type="checkbox"
                        checked={Boolean(single.shadow?.enabled)}
                        onChange={(e) =>
                          onUpdateSelected({
                            shadow: {
                              ...(single.shadow ?? DEFAULT_SHADOW),
                              enabled: e.target.checked,
                            },
                          })
                        }
                      />
                      <span>Enable Drop Shadow</span>
                    </label>
                    {single.shadow?.enabled && (
                      <>
                        <label className="cnv-slider-row">
                          <div className="cnv-slider-head">
                            <span>Blur</span>
                            <span className="mono">{single.shadow.blur}px</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={72}
                            value={single.shadow.blur}
                            onChange={(e) =>
                              onUpdateSelected({
                                shadow: { ...single.shadow!, blur: Number(e.target.value) },
                              })
                            }
                          />
                        </label>
                        <label className="cnv-slider-row">
                          <div className="cnv-slider-head">
                            <span>Offset Y</span>
                            <span className="mono">{single.shadow.offsetY}px</span>
                          </div>
                          <input
                            type="range"
                            min={-40}
                            max={60}
                            value={single.shadow.offsetY}
                            onChange={(e) =>
                              onUpdateSelected({
                                shadow: { ...single.shadow!, offsetY: Number(e.target.value) },
                              })
                            }
                          />
                        </label>
                      </>
                    )}
                  </div>
                )}
              </div>

              <span className="cnv-prop-sep" />

              <button
                id="canvas-shape-flip-h-btn"
                type="button"
                className={`cnv-prop-icon ${single.flipH ? 'active' : ''}`}
                title="Flip horizontal"
                aria-label="Flip horizontal"
                onClick={() => onUpdateSelected({ flipH: !single.flipH })}
              >
                <FlipHorizontal2 size={14} />
              </button>
              <button
                id="canvas-shape-flip-v-btn"
                type="button"
                className={`cnv-prop-icon ${single.flipV ? 'active' : ''}`}
                title="Flip vertical"
                aria-label="Flip vertical"
                onClick={() => onUpdateSelected({ flipV: !single.flipV })}
              >
                <FlipVertical2 size={14} />
              </button>
              <button
                id="canvas-shape-rot-ccw-btn"
                type="button"
                className="cnv-prop-icon"
                title="Rotate -90°"
                aria-label="Rotate counter-clockwise 90 degrees"
                onClick={() =>
                  onUpdateSelected({ rotation: ((single.rotation ?? 0) - 90 + 360) % 360 })
                }
              >
                <RotateCcw size={13} />
              </button>
              <button
                id="canvas-shape-rot-cw-btn"
                type="button"
                className="cnv-prop-icon"
                title="Rotate +90°"
                aria-label="Rotate clockwise 90 degrees"
                onClick={() =>
                  onUpdateSelected({ rotation: ((single.rotation ?? 0) + 90) % 360 })
                }
              >
                <RotateCw size={13} />
              </button>

              <span className="cnv-prop-sep" />

              {/* Width & Height with Aspect Ratio Lock */}
              <div className="cnv-prop-dim-cluster" title="Width & Height">
                <label className="cnv-prop-dim-field">
                  <span>W</span>
                  <input
                    id="canvas-shape-w-input"
                    type="number"
                    min={1}
                    max={4000}
                    className="cnv-prop-dim-input mono"
                    value={Math.round(single.w)}
                    aria-label="Width"
                    onChange={(e) => {
                      const nextW = Math.max(1, Number(e.target.value) || 1);
                      if (aspectLocked && ratio > 0) {
                        onUpdateSelected({
                          w: nextW,
                          h: Math.max(1, Math.round(nextW / ratio)),
                        });
                      } else {
                        onUpdateSelected({ w: nextW });
                      }
                    }}
                  />
                </label>
                <button
                  id="canvas-shape-aspect-lock-btn"
                  type="button"
                  className={`cnv-prop-icon compact ${aspectLocked ? 'active' : ''}`}
                  title={aspectLocked ? 'Aspect ratio locked' : 'Aspect ratio unlocked'}
                  aria-label="Toggle aspect ratio lock"
                  aria-pressed={aspectLocked}
                  onClick={() => setAspectLocked((v) => !v)}
                >
                  {aspectLocked ? <Link2 size={12} /> : <Unlink2 size={12} />}
                </button>
                <label className="cnv-prop-dim-field">
                  <span>H</span>
                  <input
                    id="canvas-shape-h-input"
                    type="number"
                    min={1}
                    max={4000}
                    className="cnv-prop-dim-input mono"
                    value={Math.round(single.h)}
                    aria-label="Height"
                    onChange={(e) => {
                      const nextH = Math.max(1, Number(e.target.value) || 1);
                      if (aspectLocked && ratio > 0) {
                        onUpdateSelected({
                          h: nextH,
                          w: Math.max(1, Math.round(nextH * ratio)),
                        });
                      } else {
                        onUpdateSelected({ h: nextH });
                      }
                    }}
                  />
                </label>
              </div>
            </>
          );
        })()}

        {/* IMAGE SELECTED */}
        {single && single.kind === 'image' && (
          <>
            <input
              ref={replaceImgRef}
              type="file"
              accept="image/*,.svg"
              style={{ display: 'none' }}
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  onReplaceSelectedImage(f);
                  e.target.value = '';
                }
              }}
            />
            <button
              type="button"
              className="cnv-prop-btn"
              onClick={() => replaceImgRef.current?.click()}
              title="Replace image with a local file"
            >
              <ImagePlus size={13} />
              <span>Replace</span>
            </button>

            <select
              className="cnv-prop-select compact"
              aria-label="Image crop mode"
              value={single.fit ?? 'cover'}
              onChange={(e) => onUpdateSelected({ fit: e.target.value as ImageFit })}
            >
              <option value="cover">Crop / Fill</option>
              <option value="contain">Fit Inside</option>
              <option value="fill">Stretch</option>
            </select>

            <button
              type="button"
              className={`cnv-prop-icon ${single.flipH ? 'active' : ''}`}
              title="Flip horizontal"
              onClick={() => onUpdateSelected({ flipH: !single.flipH })}
            >
              <FlipHorizontal2 size={14} />
            </button>
            <button
              type="button"
              className={`cnv-prop-icon ${single.flipV ? 'active' : ''}`}
              title="Flip vertical"
              onClick={() => onUpdateSelected({ flipV: !single.flipV })}
            >
              <FlipVertical2 size={14} />
            </button>

            <label className="cnv-prop-inline-slider" title="Corner radius">
              <span>Radius</span>
              <input
                type="range"
                min={0}
                max={200}
                value={single.radius ?? 0}
                onChange={(e) => onUpdateSelected({ radius: Number(e.target.value) })}
              />
            </label>

            <label className="cnv-prop-inline-slider" title="Opacity">
              <span>Opacity</span>
              <input
                type="range"
                min={0.05}
                max={1}
                step={0.05}
                value={single.opacity}
                onChange={(e) => onUpdateSelected({ opacity: Number(e.target.value) })}
              />
            </label>

            <div className="cnv-popover-anchor">
              <button
                type="button"
                className={`cnv-prop-btn ${popover === 'img-filters' ? 'active' : ''}`}
                onClick={() => togglePopover('img-filters')}
              >
                <SlidersHorizontal size={13} />
                <span>Adjust</span>
              </button>
              {popover === 'img-filters' && (
                <div className="cnv-popover-card wide" onPointerDown={(e) => e.stopPropagation()}>
                  {(
                    [
                      ['brightness', 'Brightness', 20, 200, '%'],
                      ['contrast', 'Contrast', 20, 200, '%'],
                      ['saturation', 'Saturation', 0, 200, '%'],
                      ['blur', 'Blur', 0, 20, 'px'],
                    ] as const
                  ).map(([key, label, min, max, unit]) => {
                    const f = single.filters ?? DEFAULT_FILTERS;
                    return (
                      <label key={key} className="cnv-slider-row">
                        <div className="cnv-slider-head">
                          <span>{label}</span>
                          <span className="mono">
                            {f[key]}
                            {unit}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={min}
                          max={max}
                          value={f[key]}
                          onChange={(e) =>
                            onUpdateSelected({
                              filters: { ...f, [key]: Number(e.target.value) },
                            })
                          }
                        />
                      </label>
                    );
                  })}
                  <button
                    type="button"
                    className="cnv-mini-btn"
                    onClick={() => onUpdateSelected({ filters: { ...DEFAULT_FILTERS } })}
                  >
                    Reset Adjustments
                  </button>
                </div>
              )}
            </div>
          </>
        )}

        {/* VIDEO SELECTED */}
        {single && single.kind === 'video' && (
          <>
            {onReplaceSelectedVideo && (
              <>
                <input
                  ref={replaceVideoRef}
                  type="file"
                  accept="video/*"
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) {
                      onReplaceSelectedVideo(f);
                      e.target.value = '';
                    }
                  }}
                />
                <button
                  type="button"
                  className="cnv-prop-btn"
                  onClick={() => replaceVideoRef.current?.click()}
                  title="Replace video with a local clip"
                >
                  <Film size={13} />
                  <span>Replace</span>
                </button>
              </>
            )}

            <select
              className="cnv-prop-select compact"
              aria-label="Video crop mode"
              value={single.fit ?? 'cover'}
              onChange={(e) => onUpdateSelected({ fit: e.target.value as ImageFit })}
            >
              <option value="cover">Crop / Fill</option>
              <option value="contain">Fit Inside</option>
              <option value="fill">Stretch</option>
            </select>

            <button
              type="button"
              className={`cnv-prop-btn ${single.muted ? 'active' : ''}`}
              title={single.muted ? 'Unmute video' : 'Mute video'}
              onClick={() => onUpdateSelected({ muted: !single.muted })}
            >
              {single.muted ? <VolumeX size={13} /> : <Volume2 size={13} />}
              <span>{single.muted ? 'Muted' : 'Sound'}</span>
            </button>

            <button
              type="button"
              className={`cnv-prop-btn ${single.loop !== false ? 'active' : ''}`}
              title="Toggle loop playback"
              onClick={() => onUpdateSelected({ loop: single.loop === false })}
            >
              <Repeat size={13} />
              <span>Loop</span>
            </button>

            <button
              type="button"
              className={`cnv-prop-icon ${single.flipH ? 'active' : ''}`}
              title="Flip horizontal"
              onClick={() => onUpdateSelected({ flipH: !single.flipH })}
            >
              <FlipHorizontal2 size={14} />
            </button>
            <button
              type="button"
              className={`cnv-prop-icon ${single.flipV ? 'active' : ''}`}
              title="Flip vertical"
              onClick={() => onUpdateSelected({ flipV: !single.flipV })}
            >
              <FlipVertical2 size={14} />
            </button>

            <label className="cnv-prop-inline-slider" title="Corner radius">
              <span>Radius</span>
              <input
                type="range"
                min={0}
                max={200}
                value={single.radius ?? 0}
                onChange={(e) => onUpdateSelected({ radius: Number(e.target.value) })}
              />
            </label>

            <label className="cnv-prop-inline-slider" title="Opacity">
              <span>Opacity</span>
              <input
                type="range"
                min={0.05}
                max={1}
                step={0.05}
                value={single.opacity}
                onChange={(e) => onUpdateSelected({ opacity: Number(e.target.value) })}
              />
            </label>

            <div className="cnv-popover-anchor">
              <button
                type="button"
                className={`cnv-prop-btn ${popover === 'img-filters' ? 'active' : ''}`}
                onClick={() => togglePopover('img-filters')}
              >
                <SlidersHorizontal size={13} />
                <span>Adjust</span>
              </button>
              {popover === 'img-filters' && (
                <div className="cnv-popover-card wide" onPointerDown={(e) => e.stopPropagation()}>
                  {(
                    [
                      ['brightness', 'Brightness', 20, 200, '%'],
                      ['contrast', 'Contrast', 20, 200, '%'],
                      ['saturation', 'Saturation', 0, 200, '%'],
                      ['blur', 'Blur', 0, 20, 'px'],
                    ] as const
                  ).map(([key, label, min, max, unit]) => {
                    const f = single.filters ?? DEFAULT_FILTERS;
                    return (
                      <label key={key} className="cnv-slider-row">
                        <div className="cnv-slider-head">
                          <span>{label}</span>
                          <span className="mono">
                            {f[key]}
                            {unit}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={min}
                          max={max}
                          value={f[key]}
                          onChange={(e) =>
                            onUpdateSelected({
                              filters: { ...f, [key]: Number(e.target.value) },
                            })
                          }
                        />
                      </label>
                    );
                  })}
                  <button
                    type="button"
                    className="cnv-mini-btn"
                    onClick={() => onUpdateSelected({ filters: { ...DEFAULT_FILTERS } })}
                  >
                    Reset Adjustments
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* RIGHT QUICK ACTIONS (Position / Layer Order / Group / Lock / Duplicate / Delete) */}
      {selectedLayers.length > 0 && (
        <div className="cnv-propbar-right">
          <div className="cnv-popover-anchor">
            <button
              id="canvas-position-popover-btn"
              type="button"
              className={`cnv-prop-btn ${popover === 'position' ? 'active' : ''}`}
              onClick={() => togglePopover('position')}
              title="Position & Align"
            >
              <AlignHorizontalJustifyCenter size={13} />
              <span>Position</span>
            </button>
            {popover === 'position' && (
              <div className="cnv-popover-card align-pop" onPointerDown={(e) => e.stopPropagation()}>
                <div className="cnv-section-label" style={{ marginTop: 0 }}>
                  Layer Order
                </div>
                <div className="cnv-seg-2">
                  <button
                    type="button"
                    className="cnv-seg-btn"
                    onClick={() => onReorder('up')}
                  >
                    <ArrowUp size={12} style={{ marginRight: 4, verticalAlign: '-1px' }} />
                    Forward
                  </button>
                  <button
                    type="button"
                    className="cnv-seg-btn"
                    onClick={() => onReorder('down')}
                  >
                    <ArrowDown size={12} style={{ marginRight: 4, verticalAlign: '-1px' }} />
                    Backward
                  </button>
                </div>
                <div className="cnv-section-label">Align to Page</div>
                <div className="cnv-align-grid">
                  <button type="button" onClick={() => onAlign('left')} title="Align Left">
                    <AlignHorizontalJustifyStart size={14} /> Left
                  </button>
                  <button type="button" onClick={() => onAlign('centerX')} title="Center Horizontally">
                    <AlignHorizontalJustifyCenter size={14} /> Center
                  </button>
                  <button type="button" onClick={() => onAlign('right')} title="Align Right">
                    <AlignHorizontalJustifyEnd size={14} /> Right
                  </button>
                  <button type="button" onClick={() => onAlign('top')} title="Align Top">
                    <AlignVerticalJustifyStart size={14} /> Top
                  </button>
                  <button type="button" onClick={() => onAlign('centerY')} title="Middle Vertically">
                    <AlignVerticalJustifyCenter size={14} /> Middle
                  </button>
                  <button type="button" onClick={() => onAlign('bottom')} title="Align Bottom">
                    <AlignVerticalJustifyEnd size={14} /> Bottom
                  </button>
                </div>
              </div>
            )}
          </div>

          {canGroup && (
            <button
              id="canvas-group-btn"
              type="button"
              className="cnv-prop-btn"
              title="Group selected (Cmd/Ctrl+G)"
              onClick={onGroup}
            >
              <Group size={13} />
              <span>Group</span>
            </button>
          )}
          {canUngroup && (
            <button
              id="canvas-ungroup-btn"
              type="button"
              className="cnv-prop-btn"
              title="Ungroup (Cmd/Ctrl+Shift+G)"
              onClick={onUngroup}
            >
              <Ungroup size={13} />
              <span>Ungroup</span>
            </button>
          )}

          <span className="cnv-prop-sep" />

          <button
            type="button"
            className={`cnv-prop-icon ${anyLocked ? 'active' : ''}`}
            title={anyLocked ? 'Unlock' : 'Lock'}
            onClick={onToggleLock}
          >
            {anyLocked ? <Lock size={14} /> : <Unlock size={14} />}
          </button>
          <button
            id="canvas-duplicate-btn"
            type="button"
            className="cnv-prop-icon"
            title="Duplicate (Cmd/Ctrl+D)"
            onClick={onDuplicate}
          >
            <Copy size={14} />
          </button>
          <button
            id="canvas-delete-btn"
            type="button"
            className="cnv-prop-icon danger"
            title="Delete (Backspace)"
            onClick={onDelete}
          >
            <Trash2 size={14} />
          </button>
        </div>
      )}
    </div>
  );
}
