import { useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ChevronLeft,
  Circle,
  Copy,
  Eye,
  EyeOff,
  GripVertical,
  Hexagon,
  Image as ImageIcon,
  Layers,
  LayoutTemplate,
  Lock,
  Minus,
  PanelLeftOpen,
  Shapes,
  SlidersHorizontal,
  Sparkles,
  Square,
  Star,
  Trash2,
  Triangle,
  Type,
  Unlock,
  Upload,
} from 'lucide-react';
import { FontPicker } from '../FontPicker';
import type { SharedColorPreset } from '../../lib/colorPresets';
import {
  type ColorAdjustments,
  type ImageLayer,
  type PhotoLayer,
  type PhotoLeftTab,
  type PhotoTemplatePreset,
  type ShapeKind,
  type TextLayer,
} from './types';
import { CANVAS_SIZE_PRESETS, PHOTO_TEMPLATES } from './templates';
import { AdjustmentsPanel } from './AdjustmentsPanel';

interface LeftRailProps {
  activeTab: PhotoLeftTab;
  collapsed: boolean;
  onSelectTab: (tab: PhotoLeftTab) => void;
  onToggleCollapsed: () => void;
  // Templates & document size
  docWidth: number;
  docHeight: number;
  onApplyTemplate: (template: PhotoTemplatePreset) => void;
  onResizeCanvas: (width: number, height: number) => void;
  // Elements & images
  onUploadImageClick: () => void;
  onOpenStockPhotos?: () => void;
  onAddShape: (kind: ShapeKind) => void;
  onQuickColorApply: (hex: string) => void;
  brandColors?: string[];
  // Text
  defaultFontFamily: string;
  brandFonts?: { heading?: string; body?: string };
  selectedLayer: PhotoLayer | null;
  onDefaultFontChange: (cssFont: string) => void;
  onAddTextPreset: (preset: 'heading' | 'subheading' | 'body' | 'tag' | 'quote') => void;
  // Adjustments (non-destructive per-image-layer WebGL2 engine)
  targetImageLayer: ImageLayer | null;
  colorPresets: SharedColorPreset[];
  showBefore: boolean;
  onToggleBeforeAfter: () => void;
  onBeginAdjustment: () => void;
  onChangeAdjustment: (key: keyof ColorAdjustments, value: number) => void;
  onApplyColorPreset: (preset: SharedColorPreset) => void;
  onChangeLutIntensity: (intensity: number) => void;
  onClearActiveLut: () => void;
  onImportCubeFile: (file: File) => void;
  onDeleteCustomPreset: (id: string) => void;
  onResetAdjustments: () => void;
  // Layers
  layers: PhotoLayer[]; // bottom-to-top
  selectedLayerId: string | null;
  onSelectLayer: (id: string) => void;
  onToggleVisibility: (id: string) => void;
  onToggleLock: (id: string) => void;
  onRenameLayer: (id: string, name: string) => void;
  onDuplicateLayer: (id: string) => void;
  onDeleteLayer: (id: string) => void;
  onReorderLayers: (fromBottomUp: number, toBottomUp: number) => void;
  onMoveLayerStep: (id: string, delta: 1 | -1) => void;
}

const RAIL_TABS: { id: PhotoLeftTab; label: string; icon: typeof LayoutTemplate }[] = [
  { id: 'templates', label: 'Templates', icon: LayoutTemplate },
  { id: 'elements', label: 'Elements', icon: Shapes },
  { id: 'text', label: 'Text', icon: Type },
  { id: 'adjustments', label: 'Adjust', icon: SlidersHorizontal },
  { id: 'layers', label: 'Layers', icon: Layers },
];

const SHAPE_ITEMS: { kind: ShapeKind; label: string; icon: typeof Square }[] = [
  { kind: 'rect', label: 'Rectangle', icon: Square },
  { kind: 'rounded-rect', label: 'Rounded', icon: Square },
  { kind: 'ellipse', label: 'Circle', icon: Circle },
  { kind: 'triangle', label: 'Triangle', icon: Triangle },
  { kind: 'star', label: 'Star', icon: Star },
  { kind: 'polygon', label: 'Hexagon', icon: Hexagon },
  { kind: 'line', label: 'Line', icon: Minus },
];

const STUDIO_SWATCHES = [
  '#ffffff',
  '#0f172a',
  '#3b82f6',
  '#38bdf8',
  '#8b5cf6',
  '#ec4899',
  '#f97316',
  '#eab308',
  '#10b981',
  '#ef4444',
];

export function LeftRail({
  activeTab,
  collapsed,
  onSelectTab,
  onToggleCollapsed,
  docWidth,
  docHeight,
  onApplyTemplate,
  onResizeCanvas,
  onUploadImageClick,
  onOpenStockPhotos,
  onAddShape,
  onQuickColorApply,
  brandColors,
  defaultFontFamily,
  brandFonts,
  selectedLayer,
  onDefaultFontChange,
  onAddTextPreset,
  targetImageLayer,
  colorPresets,
  showBefore,
  onToggleBeforeAfter,
  onBeginAdjustment,
  onChangeAdjustment,
  onApplyColorPreset,
  onChangeLutIntensity,
  onClearActiveLut,
  onImportCubeFile,
  onDeleteCustomPreset,
  onResetAdjustments,
  layers,
  selectedLayerId,
  onSelectLayer,
  onToggleVisibility,
  onToggleLock,
  onRenameLayer,
  onDuplicateLayer,
  onDeleteLayer,
  onReorderLayers,
  onMoveLayerStep,
}: LeftRailProps) {
  const [dragFromBottomIdx, setDragFromBottomIdx] = useState<number | null>(null);
  const [dragOverBottomIdx, setDragOverBottomIdx] = useState<number | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  const topDownLayers = [...layers].reverse();

  return (
    <div className={`photo-left-area ${collapsed ? 'drawer-collapsed' : ''}`}>
      {/* Slim Left Tab Rail */}
      <nav className="photo-icon-rail" aria-label="Photo editor tools">
        {RAIL_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = !collapsed && activeTab === tab.id;
          return (
            <button
              key={tab.id}
              id={`photo-rail-tab-${tab.id}`}
              type="button"
              className={`photo-rail-btn ${isActive ? 'active' : ''}`}
              onClick={() => {
                if (activeTab === tab.id && !collapsed) {
                  onToggleCollapsed();
                } else {
                  onSelectTab(tab.id);
                }
              }}
              aria-pressed={isActive}
              title={tab.label}
            >
              <Icon size={17} />
              <span>{tab.label}</span>
              {tab.id === 'layers' && layers.length > 0 && (
                <em className="photo-rail-count">{layers.length}</em>
              )}
            </button>
          );
        })}

        {onOpenStockPhotos && (
          <button
            id="photo-rail-stock-photos-btn"
            type="button"
            className="photo-rail-btn"
            onClick={onOpenStockPhotos}
            title="Stock Photos Library"
          >
            <ImageIcon size={17} />
            <span>Photos</span>
          </button>
        )}

        <div className="photo-rail-spacer" />

        {collapsed && (
          <button
            type="button"
            className="photo-rail-btn"
            onClick={onToggleCollapsed}
            title="Expand panel"
            aria-label="Expand left panel"
          >
            <PanelLeftOpen size={16} />
            <span>Open</span>
          </button>
        )}
      </nav>

      {/* Expandable Panel Drawer */}
      {!collapsed && (
        <aside className="photo-left-drawer" aria-label={`${activeTab} panel`}>
          <div className="photo-drawer-header">
            <span className="photo-drawer-title">
              {RAIL_TABS.find((t) => t.id === activeTab)?.label ?? 'Panel'}
            </span>
            <button
              type="button"
              className="photo-icon-mini"
              onClick={onToggleCollapsed}
              title="Collapse drawer"
              aria-label="Collapse left drawer"
            >
              <ChevronLeft size={14} />
            </button>
          </div>

          <div className="photo-drawer-body">
            {/* 1. TEMPLATES */}
            {activeTab === 'templates' && (
              <>
                <div className="photo-drawer-section">
                  <div className="photo-section-label">Starter Templates</div>
                  <div className="photo-template-grid">
                    {PHOTO_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl.id}
                        id={`photo-template-${tpl.id}`}
                        type="button"
                        className="photo-template-card"
                        onClick={() => onApplyTemplate(tpl)}
                      >
                        <div
                          className="photo-template-thumb"
                          style={{
                            background: `linear-gradient(135deg, ${tpl.swatch[0]} 0%, ${tpl.swatch[1]} 55%, ${tpl.swatch[2]} 100%)`,
                          }}
                        >
                          <span className="photo-template-dim mono">
                            {tpl.docWidth}×{tpl.docHeight}
                          </span>
                        </div>
                        <div className="photo-template-meta">
                          <strong>{tpl.name}</strong>
                          <span>{tpl.description}</span>
                        </div>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="photo-drawer-section">
                  <div className="photo-section-label">Canvas Size Presets</div>
                  <div className="photo-preset-chips">
                    {CANVAS_SIZE_PRESETS.map((preset) => {
                      const active = docWidth === preset.width && docHeight === preset.height;
                      return (
                        <button
                          key={preset.id}
                          type="button"
                          className={`photo-size-chip ${active ? 'active' : ''}`}
                          onClick={() => onResizeCanvas(preset.width, preset.height)}
                        >
                          <strong>{preset.category}</strong>
                          <span className="mono">{preset.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              </>
            )}

            {/* 2. ELEMENTS */}
            {activeTab === 'elements' && (
              <>
                <div className="photo-drawer-section">
                  <div className="photo-section-label">Media</div>
                  <button
                    id="photo-elements-upload-btn"
                    type="button"
                    className="photo-upload-card"
                    onClick={onUploadImageClick}
                  >
                    <Upload size={18} />
                    <div>
                      <strong>Upload Photo or Graphic</strong>
                      <span>PNG, JPG, WebP, SVG · 100% local</span>
                    </div>
                  </button>
                  {onOpenStockPhotos && (
                    <button
                      id="photo-elements-stock-btn"
                      type="button"
                      className="photo-upload-card"
                      style={{ marginTop: 8 }}
                      onClick={onOpenStockPhotos}
                    >
                      <ImageIcon size={18} />
                      <div>
                        <strong>Stock Photos</strong>
                        <span>CC0 Starter Pack &amp; Openverse search</span>
                      </div>
                    </button>
                  )}
                </div>

                <div className="photo-drawer-section">
                  <div className="photo-section-label">Vector Shapes</div>
                  <div className="photo-shape-grid">
                    {SHAPE_ITEMS.map((item) => {
                      const Icon = item.icon;
                      return (
                        <button
                          key={item.kind}
                          id={`photo-add-shape-${item.kind}`}
                          type="button"
                          className="photo-shape-tile"
                          onClick={() => onAddShape(item.kind)}
                        >
                          <Icon size={18} />
                          <span>{item.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="photo-drawer-section">
                  <div className="photo-section-label">
                    {brandColors && brandColors.length > 0
                      ? 'Brand & Studio Colors'
                      : 'Quick Swatches'}
                  </div>
                  <div className="photo-swatch-grid">
                    {[...(brandColors ?? []), ...STUDIO_SWATCHES]
                      .filter((c, i, arr) => arr.indexOf(c) === i)
                      .slice(0, 14)
                      .map((hex) => (
                        <button
                          key={hex}
                          type="button"
                          className="photo-color-dot"
                          style={{ backgroundColor: hex }}
                          title={`Apply ${hex} to selected layer`}
                          onClick={() => onQuickColorApply(hex)}
                        />
                      ))}
                  </div>
                </div>
              </>
            )}

            {/* 3. TEXT */}
            {activeTab === 'text' && (
              <>
                <div className="photo-drawer-section">
                  <div className="photo-section-label">Font Family</div>
                  <FontPicker
                    id="photo-left-font-picker"
                    value={
                      selectedLayer?.kind === 'text'
                        ? (selectedLayer as TextLayer).fontFamily
                        : defaultFontFamily
                    }
                    onChange={(cssFamily) => onDefaultFontChange(cssFamily)}
                    brandFonts={brandFonts}
                    ariaLabel="Choose text font"
                  />
                </div>

                <div className="photo-drawer-section">
                  <div className="photo-section-label">Add Text Layer</div>
                  <div className="photo-text-presets">
                    <button
                      id="photo-add-text-heading"
                      type="button"
                      className="photo-text-preset-btn heading"
                      onClick={() => onAddTextPreset('heading')}
                    >
                      <span>Add a Heading</span>
                      <small>72px · Bold</small>
                    </button>
                    <button
                      id="photo-add-text-subheading"
                      type="button"
                      className="photo-text-preset-btn subheading"
                      onClick={() => onAddTextPreset('subheading')}
                    >
                      <span>Add a Subheading</span>
                      <small>38px · Semibold</small>
                    </button>
                    <button
                      id="photo-add-text-body"
                      type="button"
                      className="photo-text-preset-btn body"
                      onClick={() => onAddTextPreset('body')}
                    >
                      <span>Add body copy text</span>
                      <small>22px · Regular</small>
                    </button>
                    <button
                      id="photo-add-text-tag"
                      type="button"
                      className="photo-text-preset-btn tag"
                      onClick={() => onAddTextPreset('tag')}
                    >
                      <span>MONOSPACE BADGE</span>
                      <small>15px · Tracked</small>
                    </button>
                    <button
                      id="photo-add-text-quote"
                      type="button"
                      className="photo-text-preset-btn quote"
                      onClick={() => onAddTextPreset('quote')}
                    >
                      <span>“Editorial Pull Quote”</span>
                      <small>44px · Italic Serif</small>
                    </button>
                  </div>
                </div>
              </>
            )}

            {/* 4. ADJUSTMENTS */}
            {activeTab === 'adjustments' && (
              <AdjustmentsPanel
                targetLayer={targetImageLayer}
                presets={colorPresets}
                showBefore={showBefore}
                onToggleBeforeAfter={onToggleBeforeAfter}
                onBeginEdit={onBeginAdjustment}
                onChangeAdjustment={onChangeAdjustment}
                onApplyPreset={onApplyColorPreset}
                onChangeLutIntensity={onChangeLutIntensity}
                onClearActiveLut={onClearActiveLut}
                onImportCubeFile={onImportCubeFile}
                onDeleteCustomPreset={onDeleteCustomPreset}
                onResetAdjustments={onResetAdjustments}
              />
            )}

            {/* 5. LAYERS */}
            {activeTab === 'layers' && (
              <>
                <div className="photo-layers-toolbar">
                  <button
                    type="button"
                    className="photo-mini-action"
                    onClick={onUploadImageClick}
                    title="Add image layer"
                  >
                    <ImageIcon size={13} /> Image
                  </button>
                  <button
                    type="button"
                    className="photo-mini-action"
                    onClick={() => onAddShape('rounded-rect')}
                    title="Add shape layer"
                  >
                    <Shapes size={13} /> Shape
                  </button>
                  <button
                    type="button"
                    className="photo-mini-action"
                    onClick={() => onAddTextPreset('subheading')}
                    title="Add text layer"
                  >
                    <Type size={13} /> Text
                  </button>
                </div>

                {topDownLayers.length === 0 ? (
                  <div className="photo-empty-state">
                    <Sparkles size={18} />
                    <strong>No layers yet</strong>
                    <span>Add an image, shape, text, or pick a template.</span>
                  </div>
                ) : (
                  <div className="photo-layer-stack" role="list">
                    {topDownLayers.map((layer, visualIdx) => {
                      const bottomIdx = layers.length - 1 - visualIdx;
                      const isSelected = layer.id === selectedLayerId;
                      const isDragOver = dragOverBottomIdx === bottomIdx;
                      return (
                        <div
                          key={layer.id}
                          role="listitem"
                          draggable={renamingId !== layer.id}
                          onDragStart={() => setDragFromBottomIdx(bottomIdx)}
                          onDragOver={(e) => {
                            e.preventDefault();
                            if (dragOverBottomIdx !== bottomIdx) {
                              setDragOverBottomIdx(bottomIdx);
                            }
                          }}
                          onDragLeave={() => {
                            if (dragOverBottomIdx === bottomIdx) setDragOverBottomIdx(null);
                          }}
                          onDrop={(e) => {
                            e.preventDefault();
                            if (
                              dragFromBottomIdx !== null &&
                              dragFromBottomIdx !== bottomIdx
                            ) {
                              onReorderLayers(dragFromBottomIdx, bottomIdx);
                            }
                            setDragFromBottomIdx(null);
                            setDragOverBottomIdx(null);
                          }}
                          onDragEnd={() => {
                            setDragFromBottomIdx(null);
                            setDragOverBottomIdx(null);
                          }}
                          onClick={() => onSelectLayer(layer.id)}
                          className={`photo-layer-row ${isSelected ? 'selected' : ''} ${!layer.visible ? 'is-hidden' : ''} ${layer.locked ? 'is-locked' : ''} ${isDragOver ? 'drag-over' : ''}`}
                        >
                          <div className="photo-layer-top">
                            <span className="photo-layer-grip" title="Drag to reorder z-index">
                              <GripVertical size={12} />
                            </span>

                            <span className={`photo-layer-badge kind-${layer.kind}`}>
                              {layer.kind === 'image' && <ImageIcon size={12} />}
                              {layer.kind === 'text' && <Type size={12} />}
                              {layer.kind === 'shape' && <Shapes size={12} />}
                            </span>

                            <div
                              className="photo-layer-info"
                              onDoubleClick={(e) => {
                                e.stopPropagation();
                                setRenamingId(layer.id);
                                setRenameDraft(layer.name);
                              }}
                            >
                              {renamingId === layer.id ? (
                                <input
                                  autoFocus
                                  className="photo-layer-rename-input"
                                  value={renameDraft}
                                  onChange={(e) => setRenameDraft(e.target.value)}
                                  onBlur={() => {
                                    const clean = renameDraft.trim();
                                    if (clean) onRenameLayer(layer.id, clean);
                                    setRenamingId(null);
                                  }}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') {
                                      const clean = renameDraft.trim();
                                      if (clean) onRenameLayer(layer.id, clean);
                                      setRenamingId(null);
                                    } else if (e.key === 'Escape') {
                                      setRenamingId(null);
                                    }
                                  }}
                                />
                              ) : (
                                <span className="photo-layer-name" title={layer.name}>
                                  {layer.name}
                                </span>
                              )}
                            </div>

                            <div
                              className="photo-layer-actions"
                              onClick={(e) => e.stopPropagation()}
                            >
                              <button
                                type="button"
                                className={`photo-row-btn ${!layer.visible ? 'is-off' : ''}`}
                                onClick={() => onToggleVisibility(layer.id)}
                                title={layer.visible ? 'Hide layer' : 'Show layer'}
                                aria-label={layer.visible ? 'Hide layer' : 'Show layer'}
                              >
                                {layer.visible ? <Eye size={12} /> : <EyeOff size={12} />}
                              </button>
                              <button
                                type="button"
                                className={`photo-row-btn ${layer.locked ? 'is-active' : ''}`}
                                onClick={() => onToggleLock(layer.id)}
                                title={layer.locked ? 'Unlock layer' : 'Lock layer'}
                                aria-label={layer.locked ? 'Unlock layer' : 'Lock layer'}
                              >
                                {layer.locked ? <Lock size={12} /> : <Unlock size={12} />}
                              </button>
                            </div>
                          </div>

                          <div
                            className="photo-layer-bottom"
                            onClick={(e) => e.stopPropagation()}
                          >
                            <span className="photo-layer-sub mono">
                              z{bottomIdx + 1} · {layer.opacity}%
                              {layer.mask?.enabled ? ' · Mask' : ''}
                            </span>
                            <div className="photo-layer-actions">
                              <button
                                type="button"
                                className="photo-row-btn"
                                disabled={bottomIdx === layers.length - 1}
                                onClick={() => onMoveLayerStep(layer.id, 1)}
                                title="Move layer up (higher z-index)"
                                aria-label="Move layer up"
                              >
                                <ArrowUp size={12} />
                              </button>
                              <button
                                type="button"
                                className="photo-row-btn"
                                disabled={bottomIdx === 0}
                                onClick={() => onMoveLayerStep(layer.id, -1)}
                                title="Move layer down (lower z-index)"
                                aria-label="Move layer down"
                              >
                                <ArrowDown size={12} />
                              </button>
                              <button
                                type="button"
                                className="photo-row-btn"
                                onClick={() => onDuplicateLayer(layer.id)}
                                title="Duplicate layer"
                                aria-label="Duplicate layer"
                              >
                                <Copy size={12} />
                              </button>
                              <button
                                type="button"
                                className="photo-row-btn danger"
                                onClick={() => onDeleteLayer(layer.id)}
                                title="Delete layer"
                                aria-label="Delete layer"
                              >
                                <Trash2 size={12} />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </>
            )}
          </div>
        </aside>
      )}
    </div>
  );
}
