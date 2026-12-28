import { useState } from 'react';
import {
  AlignCenter,
  AlignCenterHorizontal,
  AlignCenterVertical,
  AlignEndHorizontal,
  AlignEndVertical,
  AlignLeft,
  AlignRight,
  AlignStartHorizontal,
  AlignStartVertical,
  ArrowDown,
  ArrowDownToLine,
  ArrowUp,
  ArrowUpToLine,
  Copy,
  Crop,
  Eye,
  EyeOff,
  FlipHorizontal2,
  FlipVertical2,
  Italic,
  Layers,
  Link2,
  Link2Off,
  Lock,
  PanelRightClose,
  PanelRightOpen,
  RotateCcw,
  RotateCw,
  SlidersHorizontal,
  Strikethrough,
  Trash2,
  Underline,
  Unlock,
  Upload,
} from 'lucide-react';
import { FontPicker } from '../FontPicker';
import {
  BLEND_MODES,
  DEFAULT_BACKGROUND_GRADIENT,
  DEFAULT_LAYER_SHADOW,
  isNeutralAdjustments,
  type AdjustmentLayer,
  type BackgroundGradientConfig,
  type ImageLayer,
  type LayerBlendMode,
  type PhotoLayer,
  type ShapeKind,
  type ShapeLayer,
  type TextCaseTransform,
  type TextLayer,
} from './types';
import { CANVAS_SIZE_PRESETS } from './templates';

interface PropertiesPanelProps {
  collapsed: boolean;
  onToggleCollapsed: () => void;
  docWidth: number;
  docHeight: number;
  backgroundColor: string;
  transparentBackground: boolean;
  backgroundGradient?: BackgroundGradientConfig;
  snapEnabled: boolean;
  showGrid: boolean;
  layers: PhotoLayer[];
  selectedLayer: PhotoLayer | null;
  brandFonts?: { heading?: string; body?: string };
  onUpdateDocument: (patch: {
    docWidth?: number;
    docHeight?: number;
    backgroundColor?: string;
    transparentBackground?: boolean;
    backgroundGradient?: BackgroundGradientConfig;
    snapEnabled?: boolean;
    showGrid?: boolean;
  }) => void;
  onBeginEdit: () => void;
  onSelectLayer?: (id: string) => void;
  onUpdateLayer: (id: string, patch: Partial<PhotoLayer>, recordHistory?: boolean) => void;
  onDuplicateLayer: (id: string) => void;
  onDeleteLayer: (id: string) => void;
  onToggleLayerMask?: (id: string) => void;
  onRemoveLayerMask?: (id: string) => void;
  onMoveZIndex: (id: string, mode: 'front' | 'forward' | 'backward' | 'back') => void;
  onReplaceImageClick: () => void;
  onStartCrop: () => void;
  onOpenAdjustTab: () => void;
}

const FONT_WEIGHTS = [
  { value: 300, label: 'Light (300)' },
  { value: 400, label: 'Regular (400)' },
  { value: 500, label: 'Medium (500)' },
  { value: 600, label: 'Semibold (600)' },
  { value: 700, label: 'Bold (700)' },
  { value: 800, label: 'ExtraBold (800)' },
  { value: 900, label: 'Black (900)' },
];

const SHAPE_KINDS: { value: ShapeKind; label: string }[] = [
  { value: 'rect', label: 'Rectangle' },
  { value: 'rounded-rect', label: 'Rounded Rect' },
  { value: 'circle', label: 'Circle' },
  { value: 'ellipse', label: 'Ellipse' },
  { value: 'triangle', label: 'Triangle' },
  { value: 'star', label: 'Star' },
  { value: 'line', label: 'Line' },
  { value: 'arrow', label: 'Arrow' },
  { value: 'polygon', label: 'Polygon' },
  { value: 'badge', label: 'Badge / Pill' },
];

const TEXT_CASES: { value: TextCaseTransform; label: string }[] = [
  { value: 'none', label: 'Aa' },
  { value: 'uppercase', label: 'AA' },
  { value: 'lowercase', label: 'aa' },
  { value: 'capitalize', label: 'Title' },
];

export function PropertiesPanel({
  collapsed,
  onToggleCollapsed,
  docWidth,
  docHeight,
  backgroundColor,
  transparentBackground,
  backgroundGradient,
  snapEnabled,
  showGrid,
  layers,
  selectedLayer,
  brandFonts,
  onUpdateDocument,
  onBeginEdit,
  onSelectLayer,
  onUpdateLayer,
  onDuplicateLayer,
  onDeleteLayer,
  onToggleLayerMask,
  onRemoveLayerMask,
  onMoveZIndex,
  onReplaceImageClick,
  onStartCrop,
  onOpenAdjustTab,
}: PropertiesPanelProps) {
  const [lockAspect, setLockAspect] = useState(true);

  if (collapsed) {
    return (
      <aside className="photo-right-panel collapsed" aria-label="Properties panel collapsed">
        <button
          id="photo-expand-properties-btn"
          type="button"
          className="photo-icon-mini"
          onClick={onToggleCollapsed}
          title="Expand Properties"
          aria-label="Expand properties panel"
        >
          <PanelRightOpen size={15} />
        </button>
      </aside>
    );
  }

  const layerIndex = selectedLayer
    ? layers.findIndex((l) => l.id === selectedLayer.id)
    : -1;

  const updateWidth = (nextW: number) => {
    if (!selectedLayer || !Number.isFinite(nextW)) return;
    const clampedW = Math.max(8, Math.min(8192, Math.round(nextW)));
    if (lockAspect && selectedLayer.width > 0) {
      const ratio = selectedLayer.height / selectedLayer.width;
      const clampedH = Math.max(8, Math.min(8192, Math.round(clampedW * ratio)));
      onUpdateLayer(selectedLayer.id, { width: clampedW, height: clampedH });
    } else {
      onUpdateLayer(selectedLayer.id, { width: clampedW });
    }
  };

  const updateHeight = (nextH: number) => {
    if (!selectedLayer || !Number.isFinite(nextH)) return;
    const clampedH = Math.max(8, Math.min(8192, Math.round(nextH)));
    if (lockAspect && selectedLayer.height > 0) {
      const ratio = selectedLayer.width / selectedLayer.height;
      const clampedW = Math.max(8, Math.min(8192, Math.round(clampedH * ratio)));
      onUpdateLayer(selectedLayer.id, { width: clampedW, height: clampedH });
    } else {
      onUpdateLayer(selectedLayer.id, { height: clampedH });
    }
  };

  const alignLayer = (edge: 'left' | 'center-h' | 'right' | 'top' | 'center-v' | 'bottom') => {
    if (!selectedLayer || selectedLayer.locked) return;
    if (edge === 'left') onUpdateLayer(selectedLayer.id, { x: 0 });
    if (edge === 'center-h')
      onUpdateLayer(selectedLayer.id, { x: Math.round((docWidth - selectedLayer.width) / 2) });
    if (edge === 'right')
      onUpdateLayer(selectedLayer.id, { x: Math.round(docWidth - selectedLayer.width) });
    if (edge === 'top') onUpdateLayer(selectedLayer.id, { y: 0 });
    if (edge === 'center-v')
      onUpdateLayer(selectedLayer.id, { y: Math.round((docHeight - selectedLayer.height) / 2) });
    if (edge === 'bottom')
      onUpdateLayer(selectedLayer.id, { y: Math.round(docHeight - selectedLayer.height) });
  };

  const shadow = selectedLayer?.shadow ?? DEFAULT_LAYER_SHADOW;
  const bgGrad = { ...DEFAULT_BACKGROUND_GRADIENT, ...(backgroundGradient ?? {}) };

  const headerTitle = !selectedLayer
    ? 'Canvas Properties'
    : selectedLayer.kind === 'text'
      ? 'Text Properties'
      : selectedLayer.kind === 'image'
        ? 'Image Properties'
        : selectedLayer.kind === 'shape'
          ? 'Shape Properties'
          : 'Adjustment Properties';

  return (
    <aside
      className="photo-right-panel"
      aria-label="Properties panel"
      data-inspector-kind={selectedLayer?.kind ?? 'canvas'}
    >
      <div className="photo-drawer-header">
        <span className="photo-drawer-title" data-testid="photo-inspector-title">
          {headerTitle}
        </span>
        <button
          id="photo-collapse-properties-btn"
          type="button"
          className="photo-icon-mini"
          onClick={onToggleCollapsed}
          title="Collapse Properties"
          aria-label="Collapse properties panel"
        >
          <PanelRightClose size={14} />
        </button>
      </div>

      <div className="photo-drawer-body">
        {/* RIGHT-SIDE LIVE LAYERS PANEL (with Layer Mask & Sky Mask thumbnails) */}
        <div className="photo-prop-section photo-right-layers-section" data-testid="photo-right-layers-panel">
          <div className="photo-section-head-row">
            <span className="photo-section-label" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
              <Layers size={12} /> Layers ({layers.length})
            </span>
          </div>
          {layers.length === 0 ? (
            <div className="photo-mask-hint">No layers yet.</div>
          ) : (
            <div className="photo-right-layer-list" role="list" data-testid="photo-right-layer-list">
              {[...layers].reverse().map((layer) => {
                const isSelected = selectedLayer?.id === layer.id;
                const imgLayer = layer.kind === 'image' ? (layer as ImageLayer) : null;
                const maskUrl = layer.mask?.maskDataUrl ?? null;
                const maskEnabled = Boolean(layer.mask?.enabled);
                const isSky = Boolean(imgLayer?.skyConfig);
                return (
                  <div
                    key={layer.id}
                    role="listitem"
                    data-layer-id={layer.id}
                    data-layer-name={layer.name}
                    data-is-sky={isSky ? 'true' : undefined}
                    onClick={() => onSelectLayer?.(layer.id)}
                    className={`photo-right-layer-row ${isSelected ? 'selected' : ''} ${!layer.visible ? 'is-hidden' : ''}`}
                  >
                    <button
                      type="button"
                      className={`photo-icon-mini ${!layer.visible ? 'active' : ''}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onUpdateLayer(layer.id, { visible: !layer.visible }, true);
                      }}
                      title={layer.visible ? 'Hide layer' : 'Show layer'}
                      aria-label={layer.visible ? `Hide ${layer.name}` : `Show ${layer.name}`}
                    >
                      {layer.visible ? <Eye size={11} /> : <EyeOff size={11} />}
                    </button>

                    {/* Layer Thumbnail */}
                    <span className="photo-right-layer-thumb">
                      {imgLayer ? (
                        <img
                          src={imgLayer.src}
                          alt={layer.name}
                          crossOrigin={imgLayer.src.startsWith('data:') || imgLayer.src.startsWith('blob:') ? undefined : 'anonymous'}
                        />
                      ) : (
                        <span className="photo-right-layer-kind">{layer.kind.slice(0, 3).toUpperCase()}</span>
                      )}
                    </span>

                    {/* Live Layer Mask Thumbnail (white = visible, black = masked out) */}
                    {maskUrl && (
                      <button
                        type="button"
                        className={`photo-right-mask-thumb ${!maskEnabled ? 'disabled' : ''}`}
                        data-testid="layer-mask-thumb"
                        data-mask-kind={layer.mask?.kind ?? 'custom'}
                        title={maskEnabled ? 'Layer Mask active (click to toggle)' : 'Layer Mask disabled (click to enable)'}
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleLayerMask?.(layer.id);
                        }}
                      >
                        <img src={maskUrl} alt={`${layer.name} mask`} />
                      </button>
                    )}

                    <div className="photo-right-layer-meta">
                      <span className="photo-right-layer-name" title={layer.name}>
                        {layer.name}
                      </span>
                      <span className="photo-right-layer-sub">
                        {isSky
                          ? 'Sky AI'
                          : maskUrl
                            ? maskEnabled
                              ? `Mask${layer.mask?.backend ? ` · ${layer.mask.backend.toUpperCase()}` : ''}`
                              : 'Mask Off'
                            : layer.kind}
                      </span>
                    </div>

                    {maskUrl && !isSky && onRemoveLayerMask && (
                      <button
                        type="button"
                        className="photo-icon-mini"
                        title="Remove layer mask (restore original)"
                        aria-label={`Remove mask from ${layer.name}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onRemoveLayerMask(layer.id);
                        }}
                      >
                        <Trash2 size={11} />
                      </button>
                    )}
                    {isSky && (
                      <button
                        type="button"
                        className="photo-icon-mini danger"
                        title="Delete Sky layer"
                        aria-label="Delete Sky layer"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteLayer(layer.id);
                        }}
                      >
                        <Trash2 size={11} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {!selectedLayer ? (
          <>
            {/* CANVAS PROPERTIES */}
            <div className="photo-prop-section">
              <div className="photo-section-label">Canvas Dimensions</div>
              <div className="photo-grid-2">
                <label className="photo-num-field">
                  <span>W</span>
                  <input
                    type="number"
                    min={64}
                    max={8192}
                    value={docWidth}
                    onChange={(e) =>
                      onUpdateDocument({
                        docWidth: Math.max(64, Math.min(8192, Number(e.target.value) || docWidth)),
                      })
                    }
                  />
                </label>
                <label className="photo-num-field">
                  <span>H</span>
                  <input
                    type="number"
                    min={64}
                    max={8192}
                    value={docHeight}
                    onChange={(e) =>
                      onUpdateDocument({
                        docHeight: Math.max(
                          64,
                          Math.min(8192, Number(e.target.value) || docHeight),
                        ),
                      })
                    }
                  />
                </label>
              </div>
              <div className="photo-preset-chips compact">
                {CANVAS_SIZE_PRESETS.slice(0, 4).map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    className={`photo-size-chip ${docWidth === p.width && docHeight === p.height ? 'active' : ''}`}
                    onClick={() => onUpdateDocument({ docWidth: p.width, docHeight: p.height })}
                  >
                    <strong>{p.category}</strong>
                    <span className="mono">{p.width}×{p.height}</span>
                  </button>
                ))}
              </div>
            </div>

            <div className="photo-prop-section">
              <div className="photo-section-label">Background</div>
              <label className="photo-toggle-row">
                <span>Transparent (PNG)</span>
                <input
                  type="checkbox"
                  checked={transparentBackground}
                  onChange={(e) =>
                    onUpdateDocument({ transparentBackground: e.target.checked })
                  }
                />
              </label>

              {!transparentBackground && (
                <>
                  <label className="photo-toggle-row" style={{ marginTop: 6 }}>
                    <span>Gradient Background</span>
                    <input
                      type="checkbox"
                      checked={bgGrad.enabled}
                      onChange={(e) =>
                        onUpdateDocument({
                          backgroundGradient: { ...bgGrad, enabled: e.target.checked },
                        })
                      }
                    />
                  </label>

                  {!bgGrad.enabled ? (
                    <div className="photo-color-row" style={{ marginTop: 6 }}>
                      <span>Fill Color</span>
                      <label className="photo-color-chip">
                        <input
                          type="color"
                          value={backgroundColor}
                          onChange={(e) =>
                            onUpdateDocument({ backgroundColor: e.target.value })
                          }
                        />
                        <span className="mono">{backgroundColor.toUpperCase()}</span>
                      </label>
                    </div>
                  ) : (
                    <div className="photo-stack-gap" style={{ marginTop: 6 }}>
                      <div className="photo-grid-2">
                        <label className="photo-color-chip">
                          <input
                            type="color"
                            value={bgGrad.color1}
                            onChange={(e) =>
                              onUpdateDocument({
                                backgroundGradient: { ...bgGrad, color1: e.target.value },
                              })
                            }
                          />
                          <span className="mono">Start</span>
                        </label>
                        <label className="photo-color-chip">
                          <input
                            type="color"
                            value={bgGrad.color2}
                            onChange={(e) =>
                              onUpdateDocument({
                                backgroundGradient: { ...bgGrad, color2: e.target.value },
                              })
                            }
                          />
                          <span className="mono">End</span>
                        </label>
                      </div>
                      <div className="photo-slider-row">
                        <div className="photo-slider-head">
                          <span>Angle</span>
                          <span className="photo-slider-val mono">{bgGrad.angle}°</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={360}
                          value={bgGrad.angle}
                          onChange={(e) =>
                            onUpdateDocument({
                              backgroundGradient: { ...bgGrad, angle: Number(e.target.value) },
                            })
                          }
                          className="photo-range"
                        />
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="photo-prop-section">
              <div className="photo-section-label">Guides &amp; Snapping</div>
              <label className="photo-toggle-row">
                <span>Magnetic Snap Guides</span>
                <input
                  type="checkbox"
                  checked={snapEnabled}
                  onChange={(e) => onUpdateDocument({ snapEnabled: e.target.checked })}
                />
              </label>
              <label className="photo-toggle-row">
                <span>Rule-of-Thirds Grid</span>
                <input
                  type="checkbox"
                  checked={showGrid}
                  onChange={(e) => onUpdateDocument({ showGrid: e.target.checked })}
                />
              </label>
            </div>
          </>
        ) : (
          <>
            {/* Selected Layer Header */}
            <div className="photo-prop-section">
              <div className="photo-layer-header-edit">
                <input
                  type="text"
                  className="photo-name-input"
                  value={selectedLayer.name}
                  onChange={(e) =>
                    onUpdateLayer(selectedLayer.id, { name: e.target.value }, false)
                  }
                  aria-label="Layer name"
                />
                <button
                  type="button"
                  className={`photo-icon-mini ${!selectedLayer.visible ? 'active' : ''}`}
                  onClick={() =>
                    onUpdateLayer(selectedLayer.id, { visible: !selectedLayer.visible })
                  }
                  title={selectedLayer.visible ? 'Hide layer' : 'Show layer'}
                >
                  {selectedLayer.visible ? <Eye size={13} /> : <EyeOff size={13} />}
                </button>
                <button
                  type="button"
                  className={`photo-icon-mini ${selectedLayer.locked ? 'active' : ''}`}
                  onClick={() =>
                    onUpdateLayer(selectedLayer.id, { locked: !selectedLayer.locked })
                  }
                  title={selectedLayer.locked ? 'Unlock layer' : 'Lock layer'}
                >
                  {selectedLayer.locked ? <Lock size={13} /> : <Unlock size={13} />}
                </button>
                <button
                  type="button"
                  className="photo-icon-mini"
                  onClick={() => onDuplicateLayer(selectedLayer.id)}
                  title="Duplicate layer (Cmd/Ctrl+D)"
                >
                  <Copy size={13} />
                </button>
                <button
                  type="button"
                  className="photo-icon-mini danger"
                  onClick={() => onDeleteLayer(selectedLayer.id)}
                  title="Delete layer"
                >
                  <Trash2 size={13} />
                </button>
              </div>
            </div>

            {/* ============================================================
                TEXT PROPERTIES (Shown ONLY when a text layer is selected)
               ============================================================ */}
            {selectedLayer.kind === 'text' && (() => {
              const tl = selectedLayer as TextLayer;
              return (
                <>
                  <div className="photo-prop-section">
                    <div className="photo-section-label">Text Content</div>
                    <textarea
                      id="photo-text-content-input"
                      className="photo-textarea"
                      dir={tl.direction ?? 'auto'}
                      rows={3}
                      value={tl.text}
                      onChange={(e) => onUpdateLayer(tl.id, { text: e.target.value })}
                      aria-label="Text layer content"
                    />

                    <div className="photo-field-stack" style={{ marginTop: 8 }}>
                      <span className="photo-sub-label">Font Family</span>
                      <FontPicker
                        id="photo-props-font-picker"
                        value={tl.fontFamily}
                        onChange={(cssFamily, _name, meta) => {
                          if (meta?.rtl) {
                            onUpdateLayer(tl.id, {
                              fontFamily: cssFamily,
                              direction: 'rtl',
                              ...(tl.align === 'left' ? { align: 'right' } : {}),
                            });
                          } else {
                            onUpdateLayer(tl.id, { fontFamily: cssFamily });
                          }
                        }}
                        brandFonts={brandFonts}
                        align="right"
                        ariaLabel="Choose text layer font"
                      />
                    </div>

                    <div className="photo-grid-2" style={{ marginTop: 8 }}>
                      <select
                        id="photo-text-weight-select"
                        className="photo-select"
                        value={tl.fontWeight}
                        onChange={(e) =>
                          onUpdateLayer(tl.id, { fontWeight: Number(e.target.value) })
                        }
                        aria-label="Font weight"
                      >
                        {FONT_WEIGHTS.map((fw) => (
                          <option key={fw.value} value={fw.value}>
                            {fw.label}
                          </option>
                        ))}
                      </select>

                      <div className="photo-seg-group">
                        <button
                          id="photo-text-italic-btn"
                          type="button"
                          className={tl.fontStyle === 'italic' ? 'active' : ''}
                          onClick={() =>
                            onUpdateLayer(tl.id, {
                              fontStyle: tl.fontStyle === 'italic' ? 'normal' : 'italic',
                            })
                          }
                          title="Italic"
                        >
                          <Italic size={13} />
                        </button>
                        <button
                          id="photo-text-underline-btn"
                          type="button"
                          className={tl.underline ? 'active' : ''}
                          onClick={() => onUpdateLayer(tl.id, { underline: !tl.underline })}
                          title="Underline"
                        >
                          <Underline size={13} />
                        </button>
                        <button
                          id="photo-text-strike-btn"
                          type="button"
                          className={tl.strikethrough ? 'active' : ''}
                          onClick={() =>
                            onUpdateLayer(tl.id, { strikethrough: !tl.strikethrough })
                          }
                          title="Strikethrough"
                        >
                          <Strikethrough size={13} />
                        </button>
                      </div>
                    </div>

                    {/* Case & Alignment */}
                    <div className="photo-text-style-row" style={{ marginTop: 8 }}>
                      <div className="photo-seg-group">
                        {TEXT_CASES.map((tc) => (
                          <button
                            key={tc.value}
                            type="button"
                            className={(tl.textTransform ?? 'none') === tc.value ? 'active' : ''}
                            onClick={() => onUpdateLayer(tl.id, { textTransform: tc.value })}
                            style={{ fontSize: '0.68rem', fontWeight: 600, paddingInline: 6 }}
                            title={`Case: ${tc.label}`}
                          >
                            {tc.label}
                          </button>
                        ))}
                      </div>

                      <div className="photo-seg-group">
                        {(['left', 'center', 'right'] as const).map((al) => (
                          <button
                            key={al}
                            type="button"
                            className={tl.align === al ? 'active' : ''}
                            onClick={() => onUpdateLayer(tl.id, { align: al })}
                            title={`Align ${al}`}
                          >
                            {al === 'left' && <AlignLeft size={13} />}
                            {al === 'center' && <AlignCenter size={13} />}
                            {al === 'right' && <AlignRight size={13} />}
                          </button>
                        ))}
                      </div>
                    </div>

                    {/* Numeric + Slider: Font Size, Line Height, Letter Spacing, Max Width */}
                    <div className="photo-slider-row" style={{ marginTop: 10 }}>
                      <div className="photo-slider-head">
                        <span>Font Size</span>
                        <input
                          id="photo-text-size-input"
                          type="number"
                          className="photo-inline-num mono"
                          min={8}
                          max={400}
                          value={tl.fontSize}
                          onChange={(e) =>
                            onUpdateLayer(tl.id, {
                              fontSize: Math.max(8, Math.min(400, Number(e.target.value) || 16)),
                            })
                          }
                        />
                      </div>
                      <input
                        id="photo-text-size-slider"
                        type="range"
                        min={10}
                        max={220}
                        value={Math.min(220, tl.fontSize)}
                        onPointerDown={onBeginEdit}
                        onChange={(e) =>
                          onUpdateLayer(tl.id, { fontSize: Number(e.target.value) }, false)
                        }
                        className="photo-range"
                      />
                    </div>

                    <div className="photo-slider-row">
                      <div className="photo-slider-head">
                        <span>Line Height</span>
                        <span className="photo-slider-val mono">{tl.lineHeight.toFixed(2)}</span>
                      </div>
                      <input
                        type="range"
                        min={0.8}
                        max={2.4}
                        step={0.05}
                        value={tl.lineHeight}
                        onPointerDown={onBeginEdit}
                        onChange={(e) =>
                          onUpdateLayer(tl.id, { lineHeight: Number(e.target.value) }, false)
                        }
                        className="photo-range"
                      />
                    </div>

                    <div className="photo-slider-row">
                      <div className="photo-slider-head">
                        <span>Letter Spacing</span>
                        <span className="photo-slider-val mono">{tl.letterSpacing}px</span>
                      </div>
                      <input
                        type="range"
                        min={-4}
                        max={28}
                        step={0.5}
                        value={tl.letterSpacing}
                        onPointerDown={onBeginEdit}
                        onChange={(e) =>
                          onUpdateLayer(tl.id, { letterSpacing: Number(e.target.value) }, false)
                        }
                        className="photo-range"
                      />
                    </div>

                    <div className="photo-slider-row">
                      <div className="photo-slider-head">
                        <span>Wrap Width</span>
                        <span className="photo-slider-val mono">{Math.round(tl.width)}px</span>
                      </div>
                      <input
                        type="range"
                        min={80}
                        max={Math.max(docWidth, 1200)}
                        step={4}
                        value={Math.round(tl.width)}
                        onPointerDown={onBeginEdit}
                        onChange={(e) =>
                          onUpdateLayer(tl.id, { width: Number(e.target.value) }, false)
                        }
                        className="photo-range"
                      />
                    </div>
                  </div>

                  {/* Text Fill (Solid & Gradient), Stroke & Background Pill */}
                  <div className="photo-prop-section">
                    <div className="photo-section-head-row">
                      <span className="photo-section-label">Fill &amp; Outline</span>
                      <div className="photo-seg-group">
                        <button
                          type="button"
                          className={(tl.fillType ?? 'solid') === 'solid' ? 'active' : ''}
                          onClick={() => onUpdateLayer(tl.id, { fillType: 'solid' })}
                          style={{ fontSize: '0.65rem', paddingInline: 6 }}
                        >
                          Solid
                        </button>
                        <button
                          type="button"
                          className={tl.fillType === 'gradient' ? 'active' : ''}
                          onClick={() =>
                            onUpdateLayer(tl.id, {
                              fillType: 'gradient',
                              gradientColor2: tl.gradientColor2 ?? '#38bdf8',
                            })
                          }
                          style={{ fontSize: '0.65rem', paddingInline: 6 }}
                        >
                          Gradient
                        </button>
                      </div>
                    </div>

                    <div className="photo-color-row">
                      <span>{tl.fillType === 'gradient' ? 'Color 1' : 'Fill Color'}</span>
                      <label className="photo-color-chip">
                        <input
                          id="photo-text-color-input"
                          type="color"
                          value={tl.color}
                          onChange={(e) => onUpdateLayer(tl.id, { color: e.target.value })}
                        />
                        <span className="mono">{tl.color.toUpperCase()}</span>
                      </label>
                    </div>

                    {tl.fillType === 'gradient' && (
                      <>
                        <div className="photo-color-row" style={{ marginTop: 6 }}>
                          <span>Color 2</span>
                          <label className="photo-color-chip">
                            <input
                              type="color"
                              value={tl.gradientColor2 ?? '#38bdf8'}
                              onChange={(e) =>
                                onUpdateLayer(tl.id, { gradientColor2: e.target.value })
                              }
                            />
                            <span className="mono">
                              {(tl.gradientColor2 ?? '#38bdf8').toUpperCase()}
                            </span>
                          </label>
                        </div>
                        <div className="photo-slider-row" style={{ marginTop: 6 }}>
                          <div className="photo-slider-head">
                            <span>Gradient Angle</span>
                            <span className="photo-slider-val mono">
                              {tl.gradientAngle ?? 90}°
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={360}
                            value={tl.gradientAngle ?? 90}
                            onPointerDown={onBeginEdit}
                            onChange={(e) =>
                              onUpdateLayer(
                                tl.id,
                                { gradientAngle: Number(e.target.value) },
                                false,
                              )
                            }
                            className="photo-range"
                          />
                        </div>
                      </>
                    )}

                    {/* Stroke / Outline */}
                    <div className="photo-color-row" style={{ marginTop: 8 }}>
                      <span>Stroke Color</span>
                      <label className="photo-color-chip">
                        <input
                          id="photo-text-stroke-color"
                          type="color"
                          value={tl.strokeColor ?? '#000000'}
                          onChange={(e) => onUpdateLayer(tl.id, { strokeColor: e.target.value })}
                        />
                        <span className="mono">
                          {(tl.strokeColor ?? '#000000').toUpperCase()}
                        </span>
                      </label>
                    </div>
                    <div className="photo-slider-row" style={{ marginTop: 6 }}>
                      <div className="photo-slider-head">
                        <span>Stroke Width</span>
                        <span className="photo-slider-val mono">{tl.strokeWidth ?? 0}px</span>
                      </div>
                      <input
                        id="photo-text-stroke-width"
                        type="range"
                        min={0}
                        max={24}
                        step={0.5}
                        value={tl.strokeWidth ?? 0}
                        onPointerDown={onBeginEdit}
                        onChange={(e) =>
                          onUpdateLayer(tl.id, { strokeWidth: Number(e.target.value) }, false)
                        }
                        className="photo-range"
                      />
                    </div>

                    {/* Background Pill / Box */}
                    <label className="photo-toggle-row" style={{ marginTop: 10 }}>
                      <span>Background Pill / Box</span>
                      <input
                        id="photo-text-bg-toggle"
                        type="checkbox"
                        checked={Boolean(tl.bgEnabled)}
                        onChange={(e) =>
                          onUpdateLayer(tl.id, {
                            bgEnabled: e.target.checked,
                            bgColor: tl.bgColor ?? '#0f172a',
                            bgPaddingX: tl.bgPaddingX ?? 16,
                            bgPaddingY: tl.bgPaddingY ?? 8,
                            bgRadius: tl.bgRadius ?? 12,
                          })
                        }
                      />
                    </label>
                    {tl.bgEnabled && (
                      <div className="photo-shadow-box" style={{ marginTop: 6 }}>
                        <div className="photo-color-row">
                          <span>Pill Color</span>
                          <label className="photo-color-chip">
                            <input
                              type="color"
                              value={tl.bgColor ?? '#0f172a'}
                              onChange={(e) => onUpdateLayer(tl.id, { bgColor: e.target.value })}
                            />
                            <span className="mono">{(tl.bgColor ?? '#0f172a').toUpperCase()}</span>
                          </label>
                        </div>
                        <div className="photo-slider-row">
                          <div className="photo-slider-head">
                            <span>Padding</span>
                            <span className="photo-slider-val mono">{tl.bgPaddingX ?? 16}px</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={64}
                            value={tl.bgPaddingX ?? 16}
                            onPointerDown={onBeginEdit}
                            onChange={(e) => {
                              const px = Number(e.target.value);
                              onUpdateLayer(
                                tl.id,
                                { bgPaddingX: px, bgPaddingY: Math.round(px * 0.5) },
                                false,
                              );
                            }}
                            className="photo-range"
                          />
                        </div>
                        <div className="photo-slider-row">
                          <div className="photo-slider-head">
                            <span>Radius</span>
                            <span className="photo-slider-val mono">{tl.bgRadius ?? 12}px</span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={96}
                            value={tl.bgRadius ?? 12}
                            onPointerDown={onBeginEdit}
                            onChange={(e) =>
                              onUpdateLayer(tl.id, { bgRadius: Number(e.target.value) }, false)
                            }
                            className="photo-range"
                          />
                        </div>
                      </div>
                    )}
                  </div>
                </>
              );
            })()}

            {/* ============================================================
                SHAPE PROPERTIES (Shown ONLY when a shape layer is selected)
               ============================================================ */}
            {selectedLayer.kind === 'shape' && (() => {
              const sl = selectedLayer as ShapeLayer;
              return (
                <div className="photo-prop-section">
                  <div className="photo-section-label">Shape Style</div>
                  <select
                    className="photo-select"
                    value={sl.shapeKind}
                    onChange={(e) =>
                      onUpdateLayer(sl.id, { shapeKind: e.target.value as ShapeKind })
                    }
                    aria-label="Shape type"
                  >
                    {SHAPE_KINDS.map((sk) => (
                      <option key={sk.value} value={sk.value}>
                        {sk.label}
                      </option>
                    ))}
                  </select>

                  {sl.shapeKind !== 'line' && sl.shapeKind !== 'arrow' && (
                    <div className="photo-color-row" style={{ marginTop: 8 }}>
                      <label className="photo-check-inline">
                        <input
                          type="checkbox"
                          checked={sl.fillEnabled}
                          onChange={(e) =>
                            onUpdateLayer(sl.id, { fillEnabled: e.target.checked })
                          }
                        />
                        <span>Fill</span>
                      </label>
                      <label className="photo-color-chip">
                        <input
                          type="color"
                          value={sl.fillColor}
                          onChange={(e) =>
                            onUpdateLayer(sl.id, {
                              fillColor: e.target.value,
                              fillEnabled: true,
                            })
                          }
                        />
                        <span className="mono">{sl.fillColor.toUpperCase()}</span>
                      </label>
                    </div>
                  )}

                  <div className="photo-color-row" style={{ marginTop: 8 }}>
                    <span>Stroke</span>
                    <label className="photo-color-chip">
                      <input
                        type="color"
                        value={sl.strokeColor}
                        onChange={(e) => onUpdateLayer(sl.id, { strokeColor: e.target.value })}
                      />
                      <span className="mono">{sl.strokeColor.toUpperCase()}</span>
                    </label>
                  </div>

                  <div className="photo-slider-row" style={{ marginTop: 6 }}>
                    <div className="photo-slider-head">
                      <span>Stroke Width</span>
                      <span className="photo-slider-val mono">{sl.strokeWidth}px</span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={32}
                      value={sl.strokeWidth}
                      onPointerDown={onBeginEdit}
                      onChange={(e) =>
                        onUpdateLayer(sl.id, { strokeWidth: Number(e.target.value) }, false)
                      }
                      className="photo-range"
                    />
                  </div>

                  {sl.shapeKind === 'rounded-rect' && (
                    <div className="photo-slider-row">
                      <div className="photo-slider-head">
                        <span>Corner Radius</span>
                        <span className="photo-slider-val mono">{sl.cornerRadius}px</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={160}
                        value={sl.cornerRadius}
                        onPointerDown={onBeginEdit}
                        onChange={(e) =>
                          onUpdateLayer(sl.id, { cornerRadius: Number(e.target.value) }, false)
                        }
                        className="photo-range"
                      />
                    </div>
                  )}

                  {(sl.shapeKind === 'polygon' || sl.shapeKind === 'star') && (
                    <div className="photo-slider-row">
                      <div className="photo-slider-head">
                        <span>{sl.shapeKind === 'star' ? 'Points' : 'Sides'}</span>
                        <span className="photo-slider-val mono">{sl.sides ?? 5}</span>
                      </div>
                      <input
                        type="range"
                        min={3}
                        max={12}
                        value={sl.sides ?? 5}
                        onPointerDown={onBeginEdit}
                        onChange={(e) =>
                          onUpdateLayer(sl.id, { sides: Number(e.target.value) }, false)
                        }
                        className="photo-range"
                      />
                    </div>
                  )}
                </div>
              );
            })()}

            {/* ============================================================
                IMAGE PROPERTIES (Shown ONLY when an image layer is selected)
               ============================================================ */}
            {selectedLayer.kind === 'image' && (() => {
              const imgLayer = selectedLayer as ImageLayer;
              const hasFilters =
                !isNeutralAdjustments(imgLayer.adjustments) || Boolean(imgLayer.activeLut);
              return (
                <div className="photo-prop-section">
                  <div className="photo-section-head-row">
                    <span className="photo-section-label">Image Source</span>
                    <span className="photo-z-meta mono">
                      {imgLayer.naturalWidth}×{imgLayer.naturalHeight}
                    </span>
                  </div>
                  <div className="photo-grid-2">
                    <button
                      type="button"
                      className="photo-prop-btn"
                      onClick={onReplaceImageClick}
                    >
                      <Upload size={12} /> Replace
                    </button>
                    <button
                      type="button"
                      className="photo-prop-btn"
                      onClick={() => {
                        const scale = Math.min(
                          docWidth / Math.max(1, imgLayer.naturalWidth),
                          docHeight / Math.max(1, imgLayer.naturalHeight),
                        );
                        const w = Math.round(imgLayer.naturalWidth * scale);
                        const h = Math.round(imgLayer.naturalHeight * scale);
                        onUpdateLayer(imgLayer.id, {
                          x: Math.round((docWidth - w) / 2),
                          y: Math.round((docHeight - h) / 2),
                          width: w,
                          height: h,
                          rotation: 0,
                        });
                      }}
                    >
                      Fit Canvas
                    </button>
                  </div>
                  <div className="photo-grid-2" style={{ marginTop: 6 }}>
                    <button type="button" className="photo-prop-btn" onClick={onStartCrop}>
                      <Crop size={12} /> Crop
                    </button>
                    <button type="button" className="photo-prop-btn" onClick={onOpenAdjustTab}>
                      <SlidersHorizontal size={12} /> {hasFilters ? 'Edit Grade' : 'Adjust'}
                    </button>
                  </div>

                  {/* Mask controls */}
                  <div className="photo-mask-slot" style={{ marginTop: 10 }}>
                    <div className="photo-section-head-row">
                      <span className="photo-sub-label">
                        <Layers size={11} style={{ verticalAlign: -1, marginRight: 4 }} />
                        Mask &amp; Frame
                      </span>
                      <span className="photo-pipeline-badge mono">
                        {imgLayer.mask?.enabled
                          ? 'PIXEL MASK'
                          : imgLayer.frameMask && imgLayer.frameMask !== 'none'
                            ? imgLayer.frameMask.toUpperCase()
                            : 'NONE'}
                      </span>
                    </div>
                    {imgLayer.mask?.enabled && (
                      <div className="photo-stack-gap" style={{ marginTop: 6 }}>
                        <label className="photo-toggle-row">
                          <span>Invert Mask</span>
                          <input
                            type="checkbox"
                            checked={imgLayer.mask.inverted}
                            onChange={(e) =>
                              onUpdateLayer(imgLayer.id, {
                                mask: { ...imgLayer.mask!, inverted: e.target.checked },
                              })
                            }
                          />
                        </label>
                        <div className="photo-slider-row">
                          <div className="photo-slider-head">
                            <span>Mask Feather</span>
                            <span className="photo-slider-val mono">
                              {imgLayer.mask.feather}px
                            </span>
                          </div>
                          <input
                            type="range"
                            min={0}
                            max={40}
                            value={imgLayer.mask.feather}
                            onChange={(e) =>
                              onUpdateLayer(imgLayer.id, {
                                mask: { ...imgLayer.mask!, feather: Number(e.target.value) },
                              })
                            }
                            className="photo-range"
                          />
                        </div>
                        <button
                          type="button"
                          className="photo-prop-btn full"
                          onClick={() => onUpdateLayer(imgLayer.id, { mask: null })}
                        >
                          Remove Pixel Mask
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

            {/* ============================================================
                ADJUSTMENT LAYER PROPERTIES
               ============================================================ */}
            {selectedLayer.kind === 'adjustment' && (() => {
              const al = selectedLayer as AdjustmentLayer;
              return (
                <div className="photo-prop-section">
                  <div className="photo-section-label">Adjustment Layer Grade</div>
                  {(
                    [
                      { k: 'exposure', label: 'Exposure' },
                      { k: 'contrast', label: 'Contrast' },
                      { k: 'saturation', label: 'Saturation' },
                      { k: 'temperature', label: 'Temperature' },
                      { k: 'vibrance', label: 'Vibrance' },
                    ] as const
                  ).map(({ k, label }) => {
                    const val = al.adjustments[k] ?? 0;
                    return (
                      <div key={k} className="photo-slider-row">
                        <div className="photo-slider-head">
                          <span>{label}</span>
                          <span className="photo-slider-val mono">
                            {val > 0 ? `+${val}` : val}
                          </span>
                        </div>
                        <input
                          type="range"
                          min={-100}
                          max={100}
                          value={val}
                          onPointerDown={onBeginEdit}
                          onChange={(e) =>
                            onUpdateLayer(
                              al.id,
                              {
                                adjustments: {
                                  ...al.adjustments,
                                  [k]: Number(e.target.value),
                                },
                              },
                              false,
                            )
                          }
                          className="photo-range"
                        />
                      </div>
                    );
                  })}
                </div>
              );
            })()}

            {/* APPEARANCE (Opacity, Blend Mode, Drop Shadow) */}
            {selectedLayer.kind !== 'adjustment' && (
              <div className="photo-prop-section">
                <div className="photo-section-label">Appearance</div>
                <div className="photo-slider-row">
                  <div className="photo-slider-head">
                    <span>Opacity</span>
                    <span className="photo-slider-val mono">{selectedLayer.opacity}%</span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={100}
                    value={selectedLayer.opacity}
                    onPointerDown={onBeginEdit}
                    onChange={(e) =>
                      onUpdateLayer(selectedLayer.id, { opacity: Number(e.target.value) }, false)
                    }
                    className="photo-range"
                  />
                </div>

                <div className="photo-field-stack" style={{ marginTop: 6 }}>
                  <span className="photo-sub-label">Blend Mode</span>
                  <select
                    className="photo-select"
                    value={selectedLayer.blendMode}
                    onChange={(e) =>
                      onUpdateLayer(selectedLayer.id, {
                        blendMode: e.target.value as LayerBlendMode,
                      })
                    }
                  >
                    {BLEND_MODES.map((bm) => (
                      <option key={bm.value} value={bm.value}>
                        {bm.label}
                      </option>
                    ))}
                  </select>
                </div>

                <label className="photo-toggle-row" style={{ marginTop: 8 }}>
                  <span>Drop Shadow</span>
                  <input
                    type="checkbox"
                    checked={shadow.enabled}
                    onChange={(e) =>
                      onUpdateLayer(selectedLayer.id, {
                        shadow: { ...shadow, enabled: e.target.checked },
                      })
                    }
                  />
                </label>

                {shadow.enabled && (
                  <div className="photo-shadow-box" style={{ marginTop: 6 }}>
                    <div className="photo-color-row">
                      <span>Color</span>
                      <label className="photo-color-chip">
                        <input
                          type="color"
                          value={shadow.color}
                          onChange={(e) =>
                            onUpdateLayer(selectedLayer.id, {
                              shadow: { ...shadow, color: e.target.value },
                            })
                          }
                        />
                        <span className="mono">{shadow.color.toUpperCase()}</span>
                      </label>
                    </div>
                    <div className="photo-slider-row">
                      <div className="photo-slider-head">
                        <span>Blur</span>
                        <span className="photo-slider-val mono">{shadow.blur}px</span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={64}
                        value={shadow.blur}
                        onPointerDown={onBeginEdit}
                        onChange={(e) =>
                          onUpdateLayer(
                            selectedLayer.id,
                            { shadow: { ...shadow, blur: Number(e.target.value) } },
                            false,
                          )
                        }
                        className="photo-range"
                      />
                    </div>
                    <div className="photo-grid-2">
                      <label className="photo-num-field">
                        <span>X</span>
                        <input
                          type="number"
                          min={-80}
                          max={80}
                          value={shadow.offsetX}
                          onChange={(e) =>
                            onUpdateLayer(selectedLayer.id, {
                              shadow: { ...shadow, offsetX: Number(e.target.value) || 0 },
                            })
                          }
                        />
                      </label>
                      <label className="photo-num-field">
                        <span>Y</span>
                        <input
                          type="number"
                          min={-80}
                          max={80}
                          value={shadow.offsetY}
                          onChange={(e) =>
                            onUpdateLayer(selectedLayer.id, {
                              shadow: { ...shadow, offsetY: Number(e.target.value) || 0 },
                            })
                          }
                        />
                      </label>
                    </div>
                    <div className="photo-slider-row">
                      <div className="photo-slider-head">
                        <span>Shadow Opacity</span>
                        <span className="photo-slider-val mono">
                          {Math.round(shadow.opacity * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={shadow.opacity}
                        onPointerDown={onBeginEdit}
                        onChange={(e) =>
                          onUpdateLayer(
                            selectedLayer.id,
                            { shadow: { ...shadow, opacity: Number(e.target.value) } },
                            false,
                          )
                        }
                        className="photo-range"
                      />
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TRANSFORM, ALIGN & Z-INDEX */}
            {selectedLayer.kind !== 'adjustment' && (
              <>
                <div className="photo-prop-section">
                  <div className="photo-section-head-row">
                    <span className="photo-section-label">Transform</span>
                    <button
                      type="button"
                      className={`photo-inline-toggle ${lockAspect ? 'active' : ''}`}
                      onClick={() => setLockAspect((v) => !v)}
                      title="Lock aspect ratio"
                    >
                      {lockAspect ? <Link2 size={12} /> : <Link2Off size={12} />}
                      <span>Ratio</span>
                    </button>
                  </div>
                  <div className="photo-grid-2">
                    <label className="photo-num-field">
                      <span>X</span>
                      <input
                        type="number"
                        disabled={selectedLayer.locked}
                        value={Math.round(selectedLayer.x)}
                        onChange={(e) =>
                          onUpdateLayer(selectedLayer.id, { x: Number(e.target.value) || 0 })
                        }
                      />
                    </label>
                    <label className="photo-num-field">
                      <span>Y</span>
                      <input
                        type="number"
                        disabled={selectedLayer.locked}
                        value={Math.round(selectedLayer.y)}
                        onChange={(e) =>
                          onUpdateLayer(selectedLayer.id, { y: Number(e.target.value) || 0 })
                        }
                      />
                    </label>
                    <label className="photo-num-field">
                      <span>W</span>
                      <input
                        type="number"
                        disabled={selectedLayer.locked}
                        min={8}
                        max={8192}
                        value={Math.round(selectedLayer.width)}
                        onChange={(e) => updateWidth(Number(e.target.value))}
                      />
                    </label>
                    <label className="photo-num-field">
                      <span>H</span>
                      <input
                        type="number"
                        disabled={selectedLayer.locked}
                        min={8}
                        max={8192}
                        value={Math.round(selectedLayer.height)}
                        onChange={(e) => updateHeight(Number(e.target.value))}
                      />
                    </label>
                  </div>

                  <div className="photo-transform-row">
                    <label className="photo-num-field" style={{ flex: 1 }}>
                      <span>Rot°</span>
                      <input
                        type="number"
                        disabled={selectedLayer.locked}
                        value={Math.round(selectedLayer.rotation)}
                        onChange={(e) =>
                          onUpdateLayer(selectedLayer.id, {
                            rotation: Number(e.target.value) || 0,
                          })
                        }
                      />
                    </label>
                    <button
                      type="button"
                      className="photo-icon-mini"
                      disabled={selectedLayer.locked}
                      onClick={() =>
                        onUpdateLayer(selectedLayer.id, {
                          rotation: (selectedLayer.rotation - 90 + 360) % 360,
                        })
                      }
                      title="Rotate -90°"
                    >
                      <RotateCcw size={13} />
                    </button>
                    <button
                      type="button"
                      className="photo-icon-mini"
                      disabled={selectedLayer.locked}
                      onClick={() =>
                        onUpdateLayer(selectedLayer.id, {
                          rotation: (selectedLayer.rotation + 90) % 360,
                        })
                      }
                      title="Rotate +90°"
                    >
                      <RotateCw size={13} />
                    </button>
                    <button
                      type="button"
                      className={`photo-icon-mini ${selectedLayer.flipX ? 'active' : ''}`}
                      disabled={selectedLayer.locked}
                      onClick={() =>
                        onUpdateLayer(selectedLayer.id, { flipX: !selectedLayer.flipX })
                      }
                      title="Flip horizontal"
                    >
                      <FlipHorizontal2 size={13} />
                    </button>
                    <button
                      type="button"
                      className={`photo-icon-mini ${selectedLayer.flipY ? 'active' : ''}`}
                      disabled={selectedLayer.locked}
                      onClick={() =>
                        onUpdateLayer(selectedLayer.id, { flipY: !selectedLayer.flipY })
                      }
                      title="Flip vertical"
                    >
                      <FlipVertical2 size={13} />
                    </button>
                  </div>
                </div>

                <div className="photo-prop-section">
                  <div className="photo-section-label">Align to Canvas</div>
                  <div className="photo-align-bar">
                    <button type="button" title="Align Left" onClick={() => alignLayer('left')}>
                      <AlignStartVertical size={13} />
                    </button>
                    <button
                      type="button"
                      title="Center Horizontally"
                      onClick={() => alignLayer('center-h')}
                    >
                      <AlignCenterVertical size={13} />
                    </button>
                    <button type="button" title="Align Right" onClick={() => alignLayer('right')}>
                      <AlignEndVertical size={13} />
                    </button>
                    <button type="button" title="Align Top" onClick={() => alignLayer('top')}>
                      <AlignStartHorizontal size={13} />
                    </button>
                    <button
                      type="button"
                      title="Center Vertically"
                      onClick={() => alignLayer('center-v')}
                    >
                      <AlignCenterHorizontal size={13} />
                    </button>
                    <button type="button" title="Align Bottom" onClick={() => alignLayer('bottom')}>
                      <AlignEndHorizontal size={13} />
                    </button>
                  </div>

                  <div className="photo-section-head-row" style={{ marginTop: 8 }}>
                    <span className="photo-section-label">Z-Index Order</span>
                    <span className="photo-z-meta mono">
                      {layerIndex + 1} / {layers.length}
                    </span>
                  </div>
                  <div className="photo-z-bar">
                    <button
                      type="button"
                      disabled={layerIndex >= layers.length - 1}
                      onClick={() => onMoveZIndex(selectedLayer.id, 'front')}
                      title="Bring to Front"
                    >
                      <ArrowUpToLine size={13} /> Front
                    </button>
                    <button
                      type="button"
                      disabled={layerIndex >= layers.length - 1}
                      onClick={() => onMoveZIndex(selectedLayer.id, 'forward')}
                      title="Bring Forward"
                    >
                      <ArrowUp size={13} /> Up
                    </button>
                    <button
                      type="button"
                      disabled={layerIndex <= 0}
                      onClick={() => onMoveZIndex(selectedLayer.id, 'backward')}
                      title="Send Backward"
                    >
                      <ArrowDown size={13} /> Down
                    </button>
                    <button
                      type="button"
                      disabled={layerIndex <= 0}
                      onClick={() => onMoveZIndex(selectedLayer.id, 'back')}
                      title="Send to Back"
                    >
                      <ArrowDownToLine size={13} /> Back
                    </button>
                  </div>
                </div>
              </>
            )}
          </>
        )}
      </div>
    </aside>
  );
}
