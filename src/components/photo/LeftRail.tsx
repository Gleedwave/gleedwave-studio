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
  Wand2,
  Crop,
  RotateCw,
  SunMedium,
  Palette,
  Maximize2,
  Frame,
} from 'lucide-react';
import { FontPicker } from '../FontPicker';
import { TextPresetsPanel } from '../TextPresetsPanel';
import type { TextPreset } from '../../lib/textPresets';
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
  onAddStyledTextPreset?: (preset: TextPreset) => void;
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
  onAddStyledTextPreset,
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

  const [activeRailKey, setActiveRailKey] = useState<string>('edit');
  const [activeBasicTool, setActiveBasicTool] = useState<string>('auto-fix');

  const railButtons: {
    key: string;
    tab: PhotoLeftTab;
    label: string;
    Icon: typeof Wand2;
  }[] = [
    { key: 'edit', tab: 'adjustments', label: 'Edit', Icon: Wand2 },
    { key: 'adjust', tab: 'adjustments', label: 'Adjust', Icon: SlidersHorizontal },
    { key: 'effects', tab: 'adjustments', label: 'Effects', Icon: Sparkles },
    { key: 'text', tab: 'text', label: 'Text', Icon: Type },
    { key: 'shapes', tab: 'elements', label: 'Shapes', Icon: Shapes },
    { key: 'layers', tab: 'layers', label: 'Layers', Icon: Layers },
    { key: 'frames', tab: 'templates', label: 'Frames', Icon: Frame },
    { key: 'borders', tab: 'elements', label: 'Borders', Icon: Square },
  ];

  const topDownLayers = [...layers].reverse();

  return (
    <div className={`photo-left-area photo-v2-left-area ${collapsed ? 'drawer-collapsed' : ''}`}>
      {/* Narrow Far-Left Vertical Icon Rail */}
      <nav className="photo-icon-rail photo-v2-icon-rail" aria-label="Photo editor tools">
        {railButtons.map(({ key, tab, label, Icon }) => {
          const isActive = !collapsed && activeTab === tab && (activeRailKey === key || (tab !== 'adjustments' && tab !== 'elements'));
          return (
            <button
              key={key}
              id={`photo-rail-tab-${key}`}
              type="button"
              className={`photo-rail-btn ${isActive ? 'active' : ''}`}
              onClick={() => {
                if (activeRailKey === key && activeTab === tab && !collapsed) {
                  onToggleCollapsed();
                } else {
                  setActiveRailKey(key);
                  onSelectTab(tab);
                }
              }}
              aria-pressed={isActive}
              title={label}
            >
              <Icon size={17} />
              <span>{label}</span>
              {tab === 'layers' && layers.length > 0 && (
                <em className="photo-rail-count">{layers.length}</em>
              )}
            </button>
          );
        })}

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
        <aside className="photo-left-drawer photo-v2-drawer" aria-label={`${activeTab} panel`}>
          <div className="photo-drawer-header">
            <span className="photo-drawer-title">
              {activeTab === 'adjustments'
                ? 'BASIC'
                : RAIL_TABS.find((t) => t.id === activeTab)?.label ?? 'Panel'}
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

                <div className="photo-drawer-section" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
                  <TextPresetsPanel
                    onAddTextBox={() => onAddTextPreset('heading')}
                    onSelectPreset={(preset) => {
                      if (onAddStyledTextPreset) {
                        onAddStyledTextPreset(preset);
                      } else {
                        onAddTextPreset('heading');
                      }
                    }}
                    addButtonLabel="Add a text box"
                    surface="auto"
                  />
                </div>
              </>
            )}

            {/* 4. BASIC TOOLS + ADJUSTMENTS */}
            {activeTab === 'adjustments' && (
              <>
                <div className="photo-v2-basic-list" role="list" aria-label="Basic Photo Tools">
                  {(
                    [
                      { id: 'auto-fix', label: 'Auto-Fix', Icon: Wand2 },
                      { id: 'crop', label: 'Crop', Icon: Crop },
                      { id: 'rotate', label: 'Rotate', Icon: RotateCw },
                      { id: 'exposure', label: 'Exposure', Icon: SunMedium },
                      { id: 'colors', label: 'Colors', Icon: Palette },
                      { id: 'sharpen', label: 'Sharpen', Icon: Sparkles },
                      { id: 'resize', label: 'Resize', Icon: Maximize2 },
                    ] as const
                  ).map(({ id, label, Icon }) => (
                    <button
                      key={id}
                      id={`photo-basic-${id}`}
                      type="button"
                      className={`photo-v2-basic-row ${activeBasicTool === id ? 'active' : ''}`}
                      onClick={() => {
                        setActiveBasicTool(id);
                        if (id === 'auto-fix') {
                          onBeginAdjustment();
                          onChangeAdjustment('exposure', 8);
                          onChangeAdjustment('contrast', 14);
                          onChangeAdjustment('vibrance', 16);
                          onChangeAdjustment('clarity', 12);
                        } else if (id === 'exposure') {
                          onBeginAdjustment();
                          onChangeAdjustment('exposure', 12);
                        } else if (id === 'colors') {
                          onBeginAdjustment();
                          onChangeAdjustment('saturation', 15);
                        } else if (id === 'sharpen') {
                          onBeginAdjustment();
                          onChangeAdjustment('clarity', 24);
                        } else if (id === 'resize' || id === 'crop') {
                          onSelectTab('templates');
                        }
                      }}
                    >
                      <Icon size={15} />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>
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
              </>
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
