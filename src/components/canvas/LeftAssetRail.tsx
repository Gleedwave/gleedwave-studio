import { useRef, useState, type DragEvent } from 'react';
import {
  LayoutTemplate,
  Shapes,
  Type,
  Upload,
  Palette,
  Sparkles,
  Search,
  Plus,
  Trash2,
  ImagePlus,
  ChevronLeft,
  Check,
  Grid2x2,
} from 'lucide-react';
import {
  BACKGROUND_GRADIENTS,
  ELEMENT_CATALOG,
  FONT_PAIRING_CALLOUTS,
  SOLID_SWATCHES,
  STARTER_TEMPLATES,
  TEXTURE_OPTIONS,
  type ElementCatalogItem,
  type FontPairingPreset,
} from './templates';
import { PageThumbnail } from './LayerContent';
import { buildShapeInnerSvg } from './shapeSvg';
import { formatBytes } from './canvasStorage';
import {
  FONT_OPTIONS,
  createId,
  type BrandKit,
  type BrandTypographyPair,
  type PageBackground,
  type StarterTemplate,
  type UploadedAsset,
} from './types';

export type LeftRailTab =
  | 'templates'
  | 'elements'
  | 'text'
  | 'uploads'
  | 'background'
  | 'brand';

interface LeftAssetRailProps {
  activeTab: LeftRailTab | null;
  onSelectTab: (tab: LeftRailTab | null) => void;
  activeTemplateId?: string;
  onApplyTemplate: (tpl: StarterTemplate) => void;
  onAddElement: (item: ElementCatalogItem) => void;
  onAddTextPreset: (variant: 'heading' | 'subheading' | 'body') => void;
  onAddFontPairing: (preset: FontPairingPreset) => void;
  uploads: UploadedAsset[];
  onUploadFiles: (files: FileList | File[], kind: 'upload' | 'logo') => void;
  onInsertAsset: (asset: UploadedAsset) => void;
  onDeleteAsset: (id: string) => void;
  background: PageBackground;
  onUpdateBackground: (patch: Partial<PageBackground>) => void;
  brandKit: BrandKit;
  onUpdateBrandKit: (next: BrandKit) => void;
  onApplyBrandColor: (color: string) => void;
  onApplyBrandTypography: (pair: BrandTypographyPair) => void;
}

const RAIL_TABS: { id: LeftRailTab; label: string; icon: typeof LayoutTemplate }[] = [
  { id: 'templates', label: 'Templates', icon: LayoutTemplate },
  { id: 'elements', label: 'Elements', icon: Shapes },
  { id: 'text', label: 'Text', icon: Type },
  { id: 'uploads', label: 'Uploads', icon: Upload },
  { id: 'background', label: 'Background', icon: Palette },
  { id: 'brand', label: 'Brand Kit', icon: Sparkles },
];

const TEMPLATE_CATEGORIES = ['All', 'Marketing', 'Social', 'Video', 'Presentation', 'Print'] as const;
const ELEMENT_CATEGORIES = [
  'All',
  'Shapes',
  'Lines & Arrows',
  'Icons',
  'Badges & Stickers',
  'Frames',
] as const;

export function LeftAssetRail({
  activeTab,
  onSelectTab,
  activeTemplateId,
  onApplyTemplate,
  onAddElement,
  onAddTextPreset,
  onAddFontPairing,
  uploads,
  onUploadFiles,
  onInsertAsset,
  onDeleteAsset,
  background,
  onUpdateBackground,
  brandKit,
  onUpdateBrandKit,
  onApplyBrandColor,
  onApplyBrandTypography,
}: LeftAssetRailProps) {
  const [tplSearch, setTplSearch] = useState('');
  const [tplCategory, setTplCategory] = useState<string>('All');
  const [elCategory, setElCategory] = useState<string>('All');
  const [elSearch, setElSearch] = useState('');
  const [dropActive, setDropActive] = useState(false);
  const [newPaletteName, setNewPaletteName] = useState('');
  const [addingPalette, setAddingPalette] = useState(false);
  const [newColorHex, setNewColorHex] = useState('#2563eb');
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);

  const filteredTemplates = STARTER_TEMPLATES.filter((t) => {
    const matchesCat = tplCategory === 'All' || t.category === tplCategory;
    const q = tplSearch.trim().toLowerCase();
    const matchesQuery =
      !q ||
      t.name.toLowerCase().includes(q) ||
      t.category.toLowerCase().includes(q) ||
      t.tags.some((tag) => tag.includes(q));
    return matchesCat && matchesQuery;
  });

  const filteredElements = ELEMENT_CATALOG.filter((el) => {
    const matchesCat = elCategory === 'All' || el.category === elCategory;
    const q = elSearch.trim().toLowerCase();
    const matchesQuery =
      !q ||
      el.label.toLowerCase().includes(q) ||
      el.category.toLowerCase().includes(q);
    return matchesCat && matchesQuery;
  });

  const regularUploads = uploads.filter((u) => u.kind === 'upload');
  const brandLogos = uploads.filter((u) => u.kind === 'logo');

  const handleDrop = (e: DragEvent<HTMLDivElement>, kind: 'upload' | 'logo') => {
    e.preventDefault();
    setDropActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onUploadFiles(e.dataTransfer.files, kind);
    }
  };

  const handleAddPaletteColor = (paletteId: string, color: string) => {
    onUpdateBrandKit({
      ...brandKit,
      palettes: brandKit.palettes.map((p) =>
        p.id === paletteId && !p.colors.includes(color)
          ? { ...p, colors: [...p.colors, color] }
          : p,
      ),
    });
  };

  const handleRemovePaletteColor = (paletteId: string, idx: number) => {
    onUpdateBrandKit({
      ...brandKit,
      palettes: brandKit.palettes.map((p) =>
        p.id === paletteId
          ? { ...p, colors: p.colors.filter((_, i) => i !== idx) }
          : p,
      ),
    });
  };

  const handleCreatePalette = () => {
    const name = newPaletteName.trim() || `Palette ${brandKit.palettes.length + 1}`;
    onUpdateBrandKit({
      ...brandKit,
      palettes: [
        ...brandKit.palettes,
        { id: createId('pal'), name, colors: ['#0f172a', newColorHex, '#f8fafc'] },
      ],
    });
    setNewPaletteName('');
    setAddingPalette(false);
  };

  return (
    <div className="cnv-left-shell">
      <nav className="cnv-icon-rail" aria-label="Design assets">
        {RAIL_TABS.map((tab) => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              id={`canvas-rail-${tab.id}`}
              type="button"
              className={`cnv-rail-btn ${isActive ? 'active' : ''}`}
              onClick={() => onSelectTab(isActive ? null : tab.id)}
              title={tab.label}
            >
              <Icon size={18} strokeWidth={isActive ? 2.2 : 1.9} />
              <span>{tab.label}</span>
            </button>
          );
        })}
      </nav>

      {activeTab && (
        <aside className="cnv-asset-drawer" aria-label={`${activeTab} panel`}>
          <div className="cnv-drawer-header">
            <span className="cnv-drawer-title">
              {RAIL_TABS.find((t) => t.id === activeTab)?.label}
            </span>
            <button
              type="button"
              className="cnv-icon-btn"
              onClick={() => onSelectTab(null)}
              title="Collapse panel"
              aria-label="Collapse asset panel"
            >
              <ChevronLeft size={15} />
            </button>
          </div>

          <div className="cnv-drawer-scroll">
            {/* TEMPLATES TAB */}
            {activeTab === 'templates' && (
              <div className="cnv-drawer-stack">
                <div className="cnv-search-box">
                  <Search size={13} />
                  <input
                    id="canvas-template-search"
                    type="text"
                    placeholder="Search templates..."
                    value={tplSearch}
                    onChange={(e) => setTplSearch(e.target.value)}
                  />
                </div>

                <div className="cnv-pill-row">
                  {TEMPLATE_CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      className={`cnv-filter-pill ${tplCategory === cat ? 'active' : ''}`}
                      onClick={() => setTplCategory(cat)}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                <div className="cnv-template-grid">
                  {filteredTemplates.map((tpl) => {
                    const isActive = activeTemplateId === tpl.id;
                    return (
                      <button
                        key={tpl.id}
                        id={`canvas-tpl-${tpl.id}`}
                        type="button"
                        className={`cnv-template-card ${isActive ? 'active' : ''}`}
                        onClick={() => onApplyTemplate(tpl)}
                      >
                        <div className="cnv-template-preview">
                          <PageThumbnail page={tpl.page} maxWidth={110} maxHeight={104} />
                          {isActive && (
                            <span className="cnv-template-active-dot" title="Active template">
                              <Check size={10} />
                            </span>
                          )}
                        </div>
                        <div className="cnv-template-meta">
                          <span className="cnv-template-name">{tpl.name}</span>
                          <span className="cnv-template-dim mono">
                            {tpl.page.width}×{tpl.page.height}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                  {filteredTemplates.length === 0 && (
                    <div className="cnv-empty-hint">No templates match “{tplSearch}”.</div>
                  )}
                </div>
              </div>
            )}

            {/* ELEMENTS TAB */}
            {activeTab === 'elements' && (
              <div className="cnv-drawer-stack">
                <div className="cnv-search-box">
                  <Search size={13} />
                  <input
                    id="canvas-element-search"
                    type="text"
                    placeholder="Search shapes, icons, frames..."
                    value={elSearch}
                    onChange={(e) => setElSearch(e.target.value)}
                  />
                </div>

                <div className="cnv-pill-row">
                  {ELEMENT_CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      className={`cnv-filter-pill ${elCategory === cat ? 'active' : ''}`}
                      onClick={() => setElCategory(cat)}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                <div className="cnv-element-grid">
                  {filteredElements.map((el) => {
                    const previewSvg = buildShapeInnerSvg(
                      el.shapeType,
                      64,
                      64,
                      el.fill,
                      el.stroke ?? 'transparent',
                      el.strokeWidth ? Math.min(4, el.strokeWidth) : 0,
                      el.radius ? Math.min(14, el.radius) : 0,
                    );
                    return (
                      <button
                        key={el.id}
                        id={`canvas-${el.id}`}
                        type="button"
                        className="cnv-element-tile"
                        onClick={() => onAddElement(el)}
                        title={`Add ${el.label}`}
                      >
                        <div className="cnv-element-glyph">
                          <svg
                            width="44"
                            height="44"
                            viewBox="0 0 64 64"
                            dangerouslySetInnerHTML={{ __html: previewSvg }}
                          />
                        </div>
                        <span className="cnv-element-label">{el.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* TEXT TAB */}
            {activeTab === 'text' && (
              <div className="cnv-drawer-stack">
                <button
                  id="canvas-add-heading-btn"
                  type="button"
                  className="cnv-text-starter cnv-text-starter-h1"
                  onClick={() => onAddTextPreset('heading')}
                >
                  <span>Add a heading</span>
                  <Plus size={14} />
                </button>
                <button
                  id="canvas-add-subheading-btn"
                  type="button"
                  className="cnv-text-starter cnv-text-starter-h2"
                  onClick={() => onAddTextPreset('subheading')}
                >
                  <span>Add a subheading</span>
                  <Plus size={14} />
                </button>
                <button
                  id="canvas-add-body-btn"
                  type="button"
                  className="cnv-text-starter cnv-text-starter-body"
                  onClick={() => onAddTextPreset('body')}
                >
                  <span>Add body text</span>
                  <Plus size={14} />
                </button>

                <div className="cnv-section-label">Font-Pairing Callouts</div>
                <div className="cnv-pair-list">
                  {FONT_PAIRING_CALLOUTS.map((pair) => (
                    <button
                      key={pair.id}
                      id={`canvas-${pair.id}`}
                      type="button"
                      className="cnv-pair-card"
                      style={{
                        background: pair.previewBg,
                        color: pair.previewInk,
                      }}
                      onClick={() => onAddFontPairing(pair)}
                    >
                      <span
                        className="cnv-pair-title"
                        style={{ color: pair.previewInk }}
                      >
                        {pair.title}
                      </span>
                      <span
                        className="cnv-pair-sub"
                        style={{ color: pair.accentColor }}
                      >
                        {pair.subtitle}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {/* UPLOADS TAB */}
            {activeTab === 'uploads' && (
              <div className="cnv-drawer-stack">
                <input
                  ref={uploadInputRef}
                  type="file"
                  accept="image/*,.svg"
                  multiple
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      onUploadFiles(e.target.files, 'upload');
                      e.target.value = '';
                    }
                  }}
                />
                <div
                  id="canvas-upload-dropzone"
                  className={`cnv-dropzone ${dropActive ? 'active' : ''}`}
                  onClick={() => uploadInputRef.current?.click()}
                  onDragOver={(e) => {
                    e.preventDefault();
                    setDropActive(true);
                  }}
                  onDragLeave={() => setDropActive(false)}
                  onDrop={(e) => handleDrop(e, 'upload')}
                >
                  <ImagePlus size={20} />
                  <strong>Upload images or SVGs</strong>
                  <span>Drag & drop or click · cached in IndexedDB</span>
                </div>

                {regularUploads.length === 0 ? (
                  <div className="cnv-empty-hint">
                    Uploaded photos, PNGs, and SVG logos stay stored locally in your
                    browser across refreshes.
                  </div>
                ) : (
                  <div className="cnv-upload-grid">
                    {regularUploads.map((asset) => (
                      <div key={asset.id} className="cnv-upload-card">
                        <button
                          type="button"
                          className="cnv-upload-thumb-btn"
                          onClick={() => onInsertAsset(asset)}
                          title={`Insert ${asset.name}`}
                        >
                          <img src={asset.dataUrl} alt={asset.name} />
                        </button>
                        <div className="cnv-upload-footer">
                          <span className="cnv-upload-name" title={asset.name}>
                            {asset.name}
                          </span>
                          <span className="cnv-upload-size mono">
                            {formatBytes(asset.sizeBytes)}
                          </span>
                          <button
                            type="button"
                            className="cnv-icon-btn danger"
                            onClick={() => onDeleteAsset(asset.id)}
                            title="Remove upload"
                            aria-label={`Delete ${asset.name}`}
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* BACKGROUND TAB */}
            {activeTab === 'background' && (
              <div className="cnv-drawer-stack">
                <div className="cnv-section-label">Fill Mode</div>
                <div className="cnv-seg-4">
                  {(
                    [
                      ['solid', 'Solid'],
                      ['linear', 'Linear'],
                      ['radial', 'Radial'],
                      ['transparent', 'None'],
                    ] as const
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      id={`canvas-bg-mode-${mode}`}
                      type="button"
                      className={`cnv-seg-btn ${background.mode === mode ? 'active' : ''}`}
                      onClick={() => onUpdateBackground({ mode })}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {background.mode !== 'transparent' && (
                  <>
                    <div className="cnv-color-pick-row">
                      <label className="cnv-color-label">
                        <span>{background.mode === 'solid' ? 'Color' : 'Start'}</span>
                        <input
                          type="color"
                          value={background.colorA}
                          onChange={(e) => onUpdateBackground({ colorA: e.target.value })}
                        />
                        <span className="mono">{background.colorA}</span>
                      </label>
                      {background.mode !== 'solid' && (
                        <label className="cnv-color-label">
                          <span>End</span>
                          <input
                            type="color"
                            value={background.colorB}
                            onChange={(e) => onUpdateBackground({ colorB: e.target.value })}
                          />
                          <span className="mono">{background.colorB}</span>
                        </label>
                      )}
                    </div>

                    {background.mode === 'linear' && (
                      <label className="cnv-slider-row">
                        <div className="cnv-slider-head">
                          <span>Angle</span>
                          <span className="mono">{background.angle}°</span>
                        </div>
                        <input
                          type="range"
                          min={0}
                          max={360}
                          value={background.angle}
                          onChange={(e) =>
                            onUpdateBackground({ angle: Number(e.target.value) })
                          }
                        />
                      </label>
                    )}
                  </>
                )}

                <div className="cnv-section-label">Solid Swatches</div>
                <div className="cnv-swatch-grid">
                  {SOLID_SWATCHES.map((hex) => (
                    <button
                      key={hex}
                      type="button"
                      className={`cnv-swatch ${background.mode === 'solid' && background.colorA === hex ? 'active' : ''}`}
                      style={{ background: hex }}
                      title={hex}
                      onClick={() => onUpdateBackground({ mode: 'solid', colorA: hex })}
                    />
                  ))}
                </div>

                <div className="cnv-section-label">Curated Gradients</div>
                <div className="cnv-gradient-grid">
                  {BACKGROUND_GRADIENTS.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      className="cnv-gradient-chip"
                      style={{
                        background:
                          g.mode === 'radial'
                            ? `radial-gradient(circle, ${g.a}, ${g.b})`
                            : `linear-gradient(${g.angle}deg, ${g.a}, ${g.b})`,
                      }}
                      title={g.label}
                      onClick={() =>
                        onUpdateBackground({
                          mode: g.mode,
                          colorA: g.a,
                          colorB: g.b,
                          angle: g.angle,
                        })
                      }
                    >
                      <span>{g.label}</span>
                    </button>
                  ))}
                </div>

                <div className="cnv-section-label">
                  <Grid2x2 size={11} style={{ marginRight: 4, verticalAlign: '-1px' }} />
                  Subtle Texture
                </div>
                <div className="cnv-pill-row">
                  {TEXTURE_OPTIONS.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className={`cnv-filter-pill ${background.texture === t.id ? 'active' : ''}`}
                      onClick={() => onUpdateBackground({ texture: t.id })}
                    >
                      {t.label}
                    </button>
                  ))}
                </div>

                {background.texture !== 'none' && (
                  <label className="cnv-slider-row">
                    <div className="cnv-slider-head">
                      <span>Texture Strength</span>
                      <span className="mono">{Math.round(background.textureOpacity * 100)}%</span>
                    </div>
                    <input
                      type="range"
                      min={0.04}
                      max={0.45}
                      step={0.02}
                      value={background.textureOpacity}
                      onChange={(e) =>
                        onUpdateBackground({ textureOpacity: Number(e.target.value) })
                      }
                    />
                  </label>
                )}
              </div>
            )}

            {/* BRAND KIT TAB */}
            {activeTab === 'brand' && (
              <div className="cnv-drawer-stack">
                <div className="cnv-section-head-row">
                  <span className="cnv-section-label" style={{ margin: 0 }}>
                    Color Palettes
                  </span>
                  <button
                    type="button"
                    className="cnv-mini-btn"
                    onClick={() => setAddingPalette((v) => !v)}
                  >
                    <Plus size={11} /> New
                  </button>
                </div>

                {addingPalette && (
                  <div className="cnv-inline-form">
                    <input
                      type="text"
                      placeholder="Palette name"
                      value={newPaletteName}
                      onChange={(e) => setNewPaletteName(e.target.value)}
                    />
                    <div style={{ display: 'flex', gap: 6, alignItems: 'center' }}>
                      <input
                        type="color"
                        value={newColorHex}
                        onChange={(e) => setNewColorHex(e.target.value)}
                      />
                      <button
                        type="button"
                        className="cnv-mini-btn accent"
                        onClick={handleCreatePalette}
                      >
                        Create
                      </button>
                    </div>
                  </div>
                )}

                {brandKit.palettes.map((palette) => (
                  <div key={palette.id} className="cnv-brand-block">
                    <div className="cnv-brand-block-head">
                      <span>{palette.name}</span>
                      <label className="cnv-add-swatch-btn" title="Add color to palette">
                        <Plus size={11} />
                        <input
                          type="color"
                          value={newColorHex}
                          onChange={(e) => {
                            setNewColorHex(e.target.value);
                            handleAddPaletteColor(palette.id, e.target.value);
                          }}
                        />
                      </label>
                    </div>
                    <div className="cnv-brand-swatches">
                      {palette.colors.map((hex, idx) => (
                        <div key={`${palette.id}-${hex}-${idx}`} className="cnv-brand-swatch-wrap">
                          <button
                            type="button"
                            className="cnv-swatch"
                            style={{ background: hex }}
                            title={`Apply ${hex} to selection or background`}
                            onClick={() => onApplyBrandColor(hex)}
                          />
                          {palette.colors.length > 1 && (
                            <button
                              type="button"
                              className="cnv-swatch-x"
                              onClick={() => handleRemovePaletteColor(palette.id, idx)}
                              aria-label={`Remove ${hex}`}
                            >
                              ×
                            </button>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                ))}

                <div className="cnv-section-label">Typography Pairs</div>
                <div className="cnv-brand-typo-list">
                  {brandKit.typographyPairs.map((pair) => {
                    const headingLabel =
                      FONT_OPTIONS.find((f) => f.family === pair.headingFont)?.label ?? 'Sans';
                    const bodyLabel =
                      FONT_OPTIONS.find((f) => f.family === pair.bodyFont)?.label ?? 'Sans';
                    return (
                      <button
                        key={pair.id}
                        type="button"
                        className="cnv-brand-typo-card"
                        onClick={() => onApplyBrandTypography(pair)}
                        title="Apply font pair to text layers on this page"
                      >
                        <strong style={{ fontFamily: pair.headingFont, fontWeight: pair.headingWeight }}>
                          {pair.name}
                        </strong>
                        <span style={{ fontFamily: pair.bodyFont }}>
                          {headingLabel} + {bodyLabel}
                        </span>
                      </button>
                    );
                  })}
                </div>

                <div className="cnv-section-head-row">
                  <span className="cnv-section-label" style={{ margin: 0 }}>
                    Brand Logo Slots
                  </span>
                  <button
                    type="button"
                    className="cnv-mini-btn"
                    onClick={() => logoInputRef.current?.click()}
                  >
                    <Plus size={11} /> Add Logo
                  </button>
                </div>
                <input
                  ref={logoInputRef}
                  type="file"
                  accept="image/*,.svg"
                  multiple
                  style={{ display: 'none' }}
                  onChange={(e) => {
                    if (e.target.files && e.target.files.length > 0) {
                      onUploadFiles(e.target.files, 'logo');
                      e.target.value = '';
                    }
                  }}
                />

                {brandLogos.length === 0 ? (
                  <button
                    type="button"
                    className="cnv-logo-empty-slot"
                    onClick={() => logoInputRef.current?.click()}
                  >
                    <ImagePlus size={16} />
                    <span>Upload SVG or PNG logo slot</span>
                  </button>
                ) : (
                  <div className="cnv-logo-grid">
                    {brandLogos.map((logo) => (
                      <div key={logo.id} className="cnv-logo-slot">
                        <button
                          type="button"
                          className="cnv-logo-btn"
                          onClick={() => onInsertAsset(logo)}
                          title={`Place ${logo.name} on canvas`}
                        >
                          <img src={logo.dataUrl} alt={logo.name} />
                        </button>
                        <button
                          type="button"
                          className="cnv-logo-del"
                          onClick={() => onDeleteAsset(logo.id)}
                          aria-label={`Delete ${logo.name}`}
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </aside>
      )}
    </div>
  );
}
