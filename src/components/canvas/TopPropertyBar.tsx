import { useState } from 'react';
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
  Italic,
  Underline,
  ArrowUp,
  ArrowDown,
  Lock,
  Unlock,
  Copy,
  Trash2,
  Group,
  Ungroup,
  FlipHorizontal2,
  FlipVertical2,
  SlidersHorizontal,
  Sparkles,
  Grid,
  Magnet,
  Maximize2,
  Minus,
  Plus,
} from 'lucide-react';
import {
  DEFAULT_FILTERS,
  DEFAULT_SHADOW,
  FONT_OPTIONS,
  type CanvasLayer,
  type ImageFit,
  type PageBackground,
} from './types';

export type AlignEdge = 'left' | 'centerX' | 'right' | 'top' | 'centerY' | 'bottom';

interface TopPropertyBarProps {
  selectedLayers: CanvasLayer[];
  background: PageBackground;
  pageWidth: number;
  pageHeight: number;
  showCheckerboard: boolean;
  snapEnabled: boolean;
  onToggleCheckerboard: () => void;
  onToggleSnap: () => void;
  onOpenBackgroundTab: () => void;
  onOpenResizePopover: () => void;
  onUpdateSelected: (patch: Partial<CanvasLayer>) => void;
  onAlign: (edge: AlignEdge) => void;
  onReorder: (dir: 'up' | 'down') => void;
  onToggleLock: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onGroup: () => void;
  onUngroup: () => void;
}

type OpenPopover = null | 'text-fx' | 'spacing' | 'shape-fx' | 'img-filters' | 'align';

export function TopPropertyBar({
  selectedLayers,
  background,
  pageWidth,
  pageHeight,
  showCheckerboard,
  snapEnabled,
  onToggleCheckerboard,
  onToggleSnap,
  onOpenBackgroundTab,
  onOpenResizePopover,
  onUpdateSelected,
  onAlign,
  onReorder,
  onToggleLock,
  onDuplicate,
  onDelete,
  onGroup,
  onUngroup,
}: TopPropertyBarProps) {
  const [popover, setPopover] = useState<OpenPopover>(null);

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
        {/* NO SELECTION: Page-level controls */}
        {selectedLayers.length === 0 && (
          <>
            <button
              id="canvas-prop-resize-btn"
              type="button"
              className="cnv-prop-btn"
              onClick={onOpenResizePopover}
              title="Resize artboard or pick size preset"
            >
              <Maximize2 size={13} />
              <span className="mono">
                {pageWidth}×{pageHeight}px
              </span>
            </button>

            <span className="cnv-prop-sep" />

            <button
              type="button"
              className="cnv-prop-btn"
              onClick={onOpenBackgroundTab}
              title="Edit page background"
            >
              <span
                className="cnv-prop-swatch"
                style={{
                  background:
                    background.mode === 'transparent'
                      ? 'repeating-conic-gradient(#cbd5e1 0% 25%, #ffffff 0% 50%) 50% / 8px 8px'
                      : background.mode === 'solid'
                        ? background.colorA
                        : `linear-gradient(${background.angle}deg, ${background.colorA}, ${background.colorB})`,
                }}
              />
              <span>Background</span>
            </button>

            <button
              id="canvas-checkerboard-toggle"
              type="button"
              className={`cnv-prop-btn ${showCheckerboard ? 'active' : ''}`}
              onClick={onToggleCheckerboard}
              title="Toggle transparency checkerboard"
            >
              <Grid size={13} />
              <span>Checkerboard</span>
            </button>

            <button
              id="canvas-snap-toggle"
              type="button"
              className={`cnv-prop-btn ${snapEnabled ? 'active' : ''}`}
              onClick={onToggleSnap}
              title="Toggle smart alignment snapping"
            >
              <Magnet size={13} />
              <span>Smart Snap</span>
            </button>
          </>
        )}

        {/* MULTI-SELECTION SUMMARY */}
        {selectedLayers.length > 1 && (
          <div className="cnv-multi-badge">
            <span>{selectedLayers.length} layers selected</span>
            <label className="cnv-prop-inline-slider" title="Group Opacity">
              <span>Opacity</span>
              <input
                type="range"
                min={0.05}
                max={1}
                step={0.05}
                value={selectedLayers[0].opacity}
                onChange={(e) => onUpdateSelected({ opacity: Number(e.target.value) })}
              />
            </label>
          </div>
        )}

        {/* SINGLE TEXT LAYER SELECTED */}
        {single && single.kind === 'text' && (
          <>
            <select
              id="canvas-font-family-select"
              className="cnv-prop-select"
              aria-label="Font family"
              value={single.fontFamily ?? FONT_OPTIONS[0].family}
              onChange={(e) => onUpdateSelected({ fontFamily: e.target.value })}
            >
              {FONT_OPTIONS.map((f) => (
                <option key={f.id} value={f.family}>
                  {f.label}
                </option>
              ))}
            </select>

            <div className="cnv-stepper">
              <button
                type="button"
                className="cnv-stepper-btn"
                onClick={() =>
                  onUpdateSelected({ fontSize: Math.max(8, (single.fontSize ?? 48) - 2) })
                }
                aria-label="Decrease font size"
              >
                <Minus size={11} />
              </button>
              <input
                id="canvas-font-size-input"
                type="number"
                min={8}
                max={420}
                className="cnv-stepper-input mono"
                value={Math.round(single.fontSize ?? 48)}
                onChange={(e) => {
                  const v = Number(e.target.value);
                  if (Number.isFinite(v) && v >= 8 && v <= 420) {
                    onUpdateSelected({ fontSize: v });
                  }
                }}
                aria-label="Font size"
              />
              <button
                type="button"
                className="cnv-stepper-btn"
                onClick={() =>
                  onUpdateSelected({ fontSize: Math.min(420, (single.fontSize ?? 48) + 2) })
                }
                aria-label="Increase font size"
              >
                <Plus size={11} />
              </button>
            </div>

            <select
              id="canvas-font-weight-select"
              className="cnv-prop-select compact"
              aria-label="Font weight"
              value={single.fontWeight ?? 700}
              onChange={(e) => onUpdateSelected({ fontWeight: Number(e.target.value) })}
            >
              {[300, 400, 500, 600, 700, 800, 900].map((w) => (
                <option key={w} value={w}>
                  {w}
                </option>
              ))}
            </select>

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
                  fontWeight: (single.fontWeight ?? 700) >= 700 ? 400 : 800,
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

            <span className="cnv-prop-sep" />

            {(
              [
                ['left', AlignLeft, 'Align text left'],
                ['center', AlignCenter, 'Align text center'],
                ['right', AlignRight, 'Align text right'],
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

            <span className="cnv-prop-sep" />

            <div className="cnv-popover-anchor">
              <button
                type="button"
                className={`cnv-prop-btn ${popover === 'spacing' ? 'active' : ''}`}
                onClick={() => togglePopover('spacing')}
              >
                Spacing
              </button>
              {popover === 'spacing' && (
                <div className="cnv-popover-card" onPointerDown={(e) => e.stopPropagation()}>
                  <label className="cnv-slider-row">
                    <div className="cnv-slider-head">
                      <span>Line Height</span>
                      <span className="mono">{(single.lineHeight ?? 1.18).toFixed(2)}</span>
                    </div>
                    <input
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
                      <span>Letter Spacing</span>
                      <span className="mono">{(single.letterSpacing ?? 0).toFixed(1)}px</span>
                    </div>
                    <input
                      type="range"
                      min={-6}
                      max={18}
                      step={0.5}
                      value={single.letterSpacing ?? 0}
                      onChange={(e) =>
                        onUpdateSelected({ letterSpacing: Number(e.target.value) })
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
        )}

        {/* SINGLE SHAPE LAYER SELECTED */}
        {single && single.kind === 'shape' && (
          <>
            <label className="cnv-prop-color" title="Fill color">
              <span
                className="cnv-color-dot"
                style={{
                  background:
                    single.fill === 'transparent'
                      ? 'repeating-conic-gradient(#cbd5e1 0% 25%, #fff 0% 50%) 50% / 6px 6px'
                      : (single.fill ?? '#2563eb'),
                }}
              />
              <span className="cnv-prop-mini-lbl">Fill</span>
              <input
                type="color"
                value={single.fill && single.fill !== 'transparent' ? single.fill : '#2563eb'}
                onChange={(e) => onUpdateSelected({ fill: e.target.value, fillEnd: undefined })}
                aria-label="Shape fill color"
              />
            </label>

            <label className="cnv-prop-color" title="Stroke color">
              <span
                className="cnv-color-dot"
                style={{
                  background:
                    single.stroke && single.stroke !== 'transparent'
                      ? single.stroke
                      : '#0f172a',
                }}
              />
              <span className="cnv-prop-mini-lbl">Stroke</span>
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
                aria-label="Shape stroke color"
              />
            </label>

            <label className="cnv-prop-inline-slider" title="Stroke width">
              <span>W</span>
              <input
                type="range"
                min={0}
                max={24}
                value={single.strokeWidth ?? 0}
                onChange={(e) => onUpdateSelected({ strokeWidth: Number(e.target.value) })}
              />
              <span className="mono">{single.strokeWidth ?? 0}</span>
            </label>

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
              <span className="mono">{Math.round(single.opacity * 100)}%</span>
            </label>

            <div className="cnv-popover-anchor">
              <button
                type="button"
                className={`cnv-prop-btn ${single.shadow?.enabled || popover === 'shape-fx' ? 'active' : ''}`}
                onClick={() => togglePopover('shape-fx')}
              >
                <Sparkles size={13} />
                <span>Shadow</span>
              </button>
              {popover === 'shape-fx' && (
                <div className="cnv-popover-card" onPointerDown={(e) => e.stopPropagation()}>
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
          </>
        )}

        {/* SINGLE IMAGE LAYER SELECTED */}
        {single && single.kind === 'image' && (
          <>
            <select
              className="cnv-prop-select compact"
              aria-label="Image fit mode"
              value={single.fit ?? 'cover'}
              onChange={(e) => onUpdateSelected({ fit: e.target.value as ImageFit })}
            >
              <option value="cover">Crop / Cover</option>
              <option value="contain">Fit / Contain</option>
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
                <span>Filters</span>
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
                    Reset Filters
                  </button>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* QUICK ACTIONS (Right side of contextual bar) */}
      {selectedLayers.length > 0 && (
        <div className="cnv-propbar-right">
          <div className="cnv-popover-anchor">
            <button
              id="canvas-align-popover-btn"
              type="button"
              className={`cnv-prop-btn ${popover === 'align' ? 'active' : ''}`}
              onClick={() => togglePopover('align')}
              title="Position & Align"
            >
              <AlignHorizontalJustifyCenter size={13} />
              <span>Align</span>
            </button>
            {popover === 'align' && (
              <div className="cnv-popover-card align-pop" onPointerDown={(e) => e.stopPropagation()}>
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

          <button
            type="button"
            className="cnv-prop-icon"
            title="Bring Forward"
            onClick={() => onReorder('up')}
          >
            <ArrowUp size={14} />
          </button>
          <button
            type="button"
            className="cnv-prop-icon"
            title="Send Backward"
            onClick={() => onReorder('down')}
          >
            <ArrowDown size={14} />
          </button>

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
            title={anyLocked ? 'Unlock layer' : 'Lock layer'}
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
