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
  Download,
  Eye,
  EyeOff,
  FileJson,
  FlipHorizontal2,
  FlipVertical2,
  FolderOpen,
  Italic,
  Layers,
  Link2,
  Link2Off,
  Lock,
  PanelRightClose,
  PanelRightOpen,
  RotateCcw,
  RotateCw,
  Trash2,
  Unlock,
  Upload,
} from 'lucide-react';
import { FontPicker } from '../FontPicker';
import {
  BLEND_MODES,
  DEFAULT_LAYER_SHADOW,
  type ImageLayer,
  type LayerBlendMode,
  type PhotoLayer,
  type ShapeKind,
  type ShapeLayer,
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
  snapEnabled: boolean;
  showGrid: boolean;
  exportQuality: number;
  layers: PhotoLayer[];
  selectedLayer: PhotoLayer | null;
  brandFonts?: { heading?: string; body?: string };
  onUpdateDocument: (patch: {
    docWidth?: number;
    docHeight?: number;
    backgroundColor?: string;
    transparentBackground?: boolean;
    snapEnabled?: boolean;
    showGrid?: boolean;
    exportQuality?: number;
  }) => void;
  onBeginEdit: () => void;
  onUpdateLayer: (id: string, patch: Partial<PhotoLayer>, recordHistory?: boolean) => void;
  onDuplicateLayer: (id: string) => void;
  onDeleteLayer: (id: string) => void;
  onMoveZIndex: (id: string, mode: 'front' | 'forward' | 'backward' | 'back') => void;
  onReplaceImageClick: () => void;
  onExportPng: () => void;
  onExportJpg: () => void;
  onSaveJson: () => void;
  onLoadJsonClick: () => void;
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
  { value: 'ellipse', label: 'Ellipse' },
  { value: 'triangle', label: 'Triangle' },
  { value: 'star', label: 'Star' },
  { value: 'polygon', label: 'Polygon' },
  { value: 'line', label: 'Line' },
];

export function PropertiesPanel({
  collapsed,
  onToggleCollapsed,
  docWidth,
  docHeight,
  backgroundColor,
  transparentBackground,
  snapEnabled,
  showGrid,
  exportQuality,
  layers,
  selectedLayer,
  brandFonts,
  onUpdateDocument,
  onBeginEdit,
  onUpdateLayer,
  onDuplicateLayer,
  onDeleteLayer,
  onMoveZIndex,
  onReplaceImageClick,
  onExportPng,
  onExportJpg,
  onSaveJson,
  onLoadJsonClick,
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
      onUpdateLayer(selectedLayer.id, {
        x: Math.round((docWidth - selectedLayer.width) / 2),
      });
    if (edge === 'right')
      onUpdateLayer(selectedLayer.id, { x: Math.round(docWidth - selectedLayer.width) });
    if (edge === 'top') onUpdateLayer(selectedLayer.id, { y: 0 });
    if (edge === 'center-v')
      onUpdateLayer(selectedLayer.id, {
        y: Math.round((docHeight - selectedLayer.height) / 2),
      });
    if (edge === 'bottom')
      onUpdateLayer(selectedLayer.id, { y: Math.round(docHeight - selectedLayer.height) });
  };

  const shadow = selectedLayer?.shadow ?? DEFAULT_LAYER_SHADOW;

  return (
    <aside className="photo-right-panel" aria-label="Properties panel">
      <div className="photo-drawer-header">
        <span className="photo-drawer-title">
          {selectedLayer ? `${selectedLayer.kind.toUpperCase()} Properties` : 'Canvas Properties'}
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
        {!selectedLayer ? (
          <>
            {/* Canvas Dimensions */}
            <div className="photo-prop-section">
              <div className="photo-section-label">Artboard Size</div>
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

            {/* Canvas Background */}
            <div className="photo-prop-section">
              <div className="photo-section-label">Backdrop</div>
              <label className="photo-toggle-row">
                <span>Transparent background (PNG)</span>
                <input
                  type="checkbox"
                  checked={transparentBackground}
                  onChange={(e) =>
                    onUpdateDocument({ transparentBackground: e.target.checked })
                  }
                />
              </label>
              {!transparentBackground && (
                <div className="photo-color-row">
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
              )}
            </div>

            {/* Stage Guides */}
            <div className="photo-prop-section">
              <div className="photo-section-label">Guides & Snapping</div>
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

            {/* Export & JSON State */}
            <div className="photo-prop-section">
              <div className="photo-section-label">Export & Project JSON</div>
              <div className="photo-slider-row">
                <div className="photo-slider-head">
                  <span>JPG Quality</span>
                  <span className="photo-slider-val mono">
                    {Math.round(exportQuality * 100)}%
                  </span>
                </div>
                <input
                  type="range"
                  min={0.5}
                  max={1}
                  step={0.02}
                  value={exportQuality}
                  onChange={(e) =>
                    onUpdateDocument({ exportQuality: Number(e.target.value) })
                  }
                  className="photo-range"
                />
              </div>
              <div className="photo-grid-2">
                <button type="button" className="photo-prop-btn primary" onClick={onExportPng}>
                  <Download size={13} /> Export PNG
                </button>
                <button type="button" className="photo-prop-btn" onClick={onExportJpg}>
                  <Download size={13} /> Export JPG
                </button>
              </div>
              <div className="photo-grid-2">
                <button type="button" className="photo-prop-btn" onClick={onSaveJson}>
                  <FileJson size={13} /> Save JSON
                </button>
                <button type="button" className="photo-prop-btn" onClick={onLoadJsonClick}>
                  <FolderOpen size={13} /> Load JSON
                </button>
              </div>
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

            {/* Align & Z-Index */}
            <div className="photo-prop-section">
              <div className="photo-section-label">Align to Canvas</div>
              <div className="photo-align-bar">
                <button type="button" title="Align Left" onClick={() => alignLayer('left')}>
                  <AlignStartVertical size={13} />
                </button>
                <button type="button" title="Center Horizontally" onClick={() => alignLayer('center-h')}>
                  <AlignCenterVertical size={13} />
                </button>
                <button type="button" title="Align Right" onClick={() => alignLayer('right')}>
                  <AlignEndVertical size={13} />
                </button>
                <button type="button" title="Align Top" onClick={() => alignLayer('top')}>
                  <AlignStartHorizontal size={13} />
                </button>
                <button type="button" title="Center Vertically" onClick={() => alignLayer('center-v')}>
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

            {/* Transform */}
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

            {/* TEXT PROPERTIES (with reused FontPicker) */}
            {selectedLayer.kind === 'text' && (
              <div className="photo-prop-section">
                <div className="photo-section-label">Typography</div>
                <textarea
                  className="photo-textarea"
                  dir={(selectedLayer as TextLayer).direction ?? 'auto'}
                  rows={3}
                  value={(selectedLayer as TextLayer).text}
                  onChange={(e) =>
                    onUpdateLayer(selectedLayer.id, { text: e.target.value })
                  }
                  aria-label="Text layer content"
                />

                <div className="photo-field-stack">
                  <span className="photo-sub-label">Font Family</span>
                  <FontPicker
                    id="photo-props-font-picker"
                    value={(selectedLayer as TextLayer).fontFamily}
                    onChange={(cssFamily, _name, meta) => {
                      const tl = selectedLayer as TextLayer;
                      if (meta?.rtl) {
                        onUpdateLayer(selectedLayer.id, {
                          fontFamily: cssFamily,
                          direction: 'rtl',
                          ...(tl.align === 'left' ? { align: 'right' } : {}),
                        });
                      } else {
                        onUpdateLayer(selectedLayer.id, { fontFamily: cssFamily });
                      }
                    }}
                    brandFonts={brandFonts}
                    align="right"
                    ariaLabel="Choose text layer font"
                  />
                </div>

                <div className="photo-grid-2">
                  <label className="photo-num-field">
                    <span>Size</span>
                    <input
                      type="number"
                      min={8}
                      max={600}
                      value={(selectedLayer as TextLayer).fontSize}
                      onChange={(e) =>
                        onUpdateLayer(selectedLayer.id, {
                          fontSize: Math.max(8, Math.min(600, Number(e.target.value) || 16)),
                        })
                      }
                    />
                  </label>
                  <select
                    className="photo-select"
                    value={(selectedLayer as TextLayer).fontWeight}
                    onChange={(e) =>
                      onUpdateLayer(selectedLayer.id, {
                        fontWeight: Number(e.target.value),
                      })
                    }
                    aria-label="Font weight"
                  >
                    {FONT_WEIGHTS.map((fw) => (
                      <option key={fw.value} value={fw.value}>
                        {fw.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="photo-text-style-row">
                  <label className="photo-color-chip">
                    <input
                      type="color"
                      value={(selectedLayer as TextLayer).color}
                      onChange={(e) =>
                        onUpdateLayer(selectedLayer.id, { color: e.target.value })
                      }
                    />
                    <span className="mono">
                      {(selectedLayer as TextLayer).color.toUpperCase()}
                    </span>
                  </label>

                  <div className="photo-seg-group">
                    {(['left', 'center', 'right'] as const).map((al) => (
                      <button
                        key={al}
                        type="button"
                        className={(selectedLayer as TextLayer).align === al ? 'active' : ''}
                        onClick={() => onUpdateLayer(selectedLayer.id, { align: al })}
                        title={`Align ${al}`}
                      >
                        {al === 'left' && <AlignLeft size={13} />}
                        {al === 'center' && <AlignCenter size={13} />}
                        {al === 'right' && <AlignRight size={13} />}
                      </button>
                    ))}
                    <button
                      type="button"
                      className={
                        (selectedLayer as TextLayer).fontStyle === 'italic' ? 'active' : ''
                      }
                      onClick={() =>
                        onUpdateLayer(selectedLayer.id, {
                          fontStyle:
                            (selectedLayer as TextLayer).fontStyle === 'italic'
                              ? 'normal'
                              : 'italic',
                        })
                      }
                      title="Italic"
                    >
                      <Italic size={13} />
                    </button>
                    <button
                      id="photo-text-rtl-btn"
                      type="button"
                      className={
                        (selectedLayer as TextLayer).direction === 'rtl' ? 'active' : ''
                      }
                      aria-pressed={(selectedLayer as TextLayer).direction === 'rtl'}
                      onClick={() => {
                        const tl = selectedLayer as TextLayer;
                        const nextRtl = tl.direction !== 'rtl';
                        onUpdateLayer(selectedLayer.id, {
                          direction: nextRtl ? 'rtl' : 'auto',
                          ...(nextRtl && tl.align === 'left'
                            ? { align: 'right' }
                            : !nextRtl && tl.align === 'right'
                              ? { align: 'left' }
                              : {}),
                        });
                      }}
                      title={
                        (selectedLayer as TextLayer).direction === 'rtl'
                          ? 'Right-to-Left active (click for Auto)'
                          : 'Text direction: Auto (click for RTL / Arabic)'
                      }
                      style={{ fontSize: '0.64rem', fontWeight: 700, paddingInline: 6 }}
                    >
                      RTL
                    </button>
                  </div>
                </div>

                <div className="photo-slider-row">
                  <div className="photo-slider-head">
                    <span>Line Height</span>
                    <span className="photo-slider-val mono">
                      {(selectedLayer as TextLayer).lineHeight.toFixed(2)}
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.8}
                    max={2.4}
                    step={0.05}
                    value={(selectedLayer as TextLayer).lineHeight}
                    onPointerDown={onBeginEdit}
                    onChange={(e) =>
                      onUpdateLayer(
                        selectedLayer.id,
                        { lineHeight: Number(e.target.value) },
                        false,
                      )
                    }
                    className="photo-range"
                  />
                </div>

                <div className="photo-slider-row">
                  <div className="photo-slider-head">
                    <span>Letter Spacing</span>
                    <span className="photo-slider-val mono">
                      {(selectedLayer as TextLayer).letterSpacing}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={-4}
                    max={24}
                    step={0.5}
                    value={(selectedLayer as TextLayer).letterSpacing}
                    onPointerDown={onBeginEdit}
                    onChange={(e) =>
                      onUpdateLayer(
                        selectedLayer.id,
                        { letterSpacing: Number(e.target.value) },
                        false,
                      )
                    }
                    className="photo-range"
                  />
                </div>
              </div>
            )}

            {/* SHAPE PROPERTIES */}
            {selectedLayer.kind === 'shape' && (
              <div className="photo-prop-section">
                <div className="photo-section-label">Shape Style</div>
                <select
                  className="photo-select"
                  value={(selectedLayer as ShapeLayer).shapeKind}
                  onChange={(e) =>
                    onUpdateLayer(selectedLayer.id, {
                      shapeKind: e.target.value as ShapeKind,
                    })
                  }
                  aria-label="Shape type"
                >
                  {SHAPE_KINDS.map((sk) => (
                    <option key={sk.value} value={sk.value}>
                      {sk.label}
                    </option>
                  ))}
                </select>

                {(selectedLayer as ShapeLayer).shapeKind !== 'line' && (
                  <div className="photo-color-row">
                    <label className="photo-check-inline">
                      <input
                        type="checkbox"
                        checked={(selectedLayer as ShapeLayer).fillEnabled}
                        onChange={(e) =>
                          onUpdateLayer(selectedLayer.id, {
                            fillEnabled: e.target.checked,
                          })
                        }
                      />
                      <span>Fill</span>
                    </label>
                    <label className="photo-color-chip">
                      <input
                        type="color"
                        value={(selectedLayer as ShapeLayer).fillColor}
                        onChange={(e) =>
                          onUpdateLayer(selectedLayer.id, {
                            fillColor: e.target.value,
                            fillEnabled: true,
                          })
                        }
                      />
                      <span className="mono">
                        {(selectedLayer as ShapeLayer).fillColor.toUpperCase()}
                      </span>
                    </label>
                  </div>
                )}

                <div className="photo-color-row">
                  <span>Stroke</span>
                  <label className="photo-color-chip">
                    <input
                      type="color"
                      value={(selectedLayer as ShapeLayer).strokeColor}
                      onChange={(e) =>
                        onUpdateLayer(selectedLayer.id, { strokeColor: e.target.value })
                      }
                    />
                    <span className="mono">
                      {(selectedLayer as ShapeLayer).strokeColor.toUpperCase()}
                    </span>
                  </label>
                </div>

                <div className="photo-slider-row">
                  <div className="photo-slider-head">
                    <span>Stroke Width</span>
                    <span className="photo-slider-val mono">
                      {(selectedLayer as ShapeLayer).strokeWidth}px
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0}
                    max={32}
                    step={1}
                    value={(selectedLayer as ShapeLayer).strokeWidth}
                    onPointerDown={onBeginEdit}
                    onChange={(e) =>
                      onUpdateLayer(
                        selectedLayer.id,
                        { strokeWidth: Number(e.target.value) },
                        false,
                      )
                    }
                    className="photo-range"
                  />
                </div>

                {(selectedLayer as ShapeLayer).shapeKind === 'rounded-rect' && (
                  <div className="photo-slider-row">
                    <div className="photo-slider-head">
                      <span>Corner Radius</span>
                      <span className="photo-slider-val mono">
                        {(selectedLayer as ShapeLayer).cornerRadius}px
                      </span>
                    </div>
                    <input
                      type="range"
                      min={0}
                      max={160}
                      step={1}
                      value={(selectedLayer as ShapeLayer).cornerRadius}
                      onPointerDown={onBeginEdit}
                      onChange={(e) =>
                        onUpdateLayer(
                          selectedLayer.id,
                          { cornerRadius: Number(e.target.value) },
                          false,
                        )
                      }
                      className="photo-range"
                    />
                  </div>
                )}
              </div>
            )}

            {/* IMAGE PROPERTIES & MODULAR PIXEL MASK SLOT */}
            {selectedLayer.kind === 'image' && (
              <div className="photo-prop-section">
                <div className="photo-section-head-row">
                  <span className="photo-section-label">Image Source</span>
                  <span className="photo-z-meta mono">
                    {(selectedLayer as ImageLayer).naturalWidth}×
                    {(selectedLayer as ImageLayer).naturalHeight}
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
                      const imgLayer = selectedLayer as ImageLayer;
                      const scale = Math.min(
                        docWidth / Math.max(1, imgLayer.naturalWidth),
                        docHeight / Math.max(1, imgLayer.naturalHeight),
                      );
                      const w = Math.round(imgLayer.naturalWidth * scale);
                      const h = Math.round(imgLayer.naturalHeight * scale);
                      onUpdateLayer(selectedLayer.id, {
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

                <div className="photo-mask-slot">
                  <div className="photo-section-head-row">
                    <span className="photo-sub-label">
                      <Layers size={11} style={{ verticalAlign: -1, marginRight: 4 }} />
                      Pixel Mask Pipeline
                    </span>
                    <span className="photo-pipeline-badge mono">
                      {selectedLayer.mask?.enabled ? 'ACTIVE' : 'READY'}
                    </span>
                  </div>
                  <p className="photo-mask-hint">
                    {selectedLayer.mask?.enabled
                      ? `Mask enabled (feather ${selectedLayer.mask.feather}px${selectedLayer.mask.inverted ? ', inverted' : ''}).`
                      : 'Serializable alpha mask slot ready for brush & AI pixel masks.'}
                  </p>
                </div>
              </div>
            )}

            {/* APPEARANCE (ALL LAYERS) */}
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
                    onUpdateLayer(
                      selectedLayer.id,
                      { opacity: Number(e.target.value) },
                      false,
                    )
                  }
                  className="photo-range"
                />
              </div>

              <div className="photo-field-stack">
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
                <div className="photo-shadow-box">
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
                </div>
              )}
            </div>
          </>
        )}
      </div>
    </aside>
  );
}
