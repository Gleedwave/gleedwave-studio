import { useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import {
  LayoutTemplate,
  Shapes,
  Type,
  Upload,
  Palette,
  Layers,
  Search,
  Plus,
  Trash2,
  ImagePlus,
  ChevronLeft,
  Check,
  Grid2x2,
  Eye,
  EyeOff,
  Lock,
  Unlock,
  ArrowUp,
  ArrowDown,
  Image as ImageIcon,
  Folder,
  Loader2,
  Sparkles,
  ExternalLink,
} from 'lucide-react';
import { Link } from 'react-router-dom';
import type { BrandKit } from '../../utils/brainStore';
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
  ensureThumbPacksForEntries,
  getCachedTemplateDocument,
  getCachedTemplateThumb,
  subscribeThumbCache,
  type TemplateCatalogEntry,
} from './templateCatalog';
import type {
  CanvasLayer,
  PageBackground,
  StarterTemplate,
  UploadedAsset,
} from './types';

export type LeftRailTab =
  | 'design'
  | 'brand'
  | 'elements'
  | 'text'
  | 'uploads'
  | 'background'
  | 'layers';

interface LeftAssetRailProps {
  activeTab: LeftRailTab | null;
  onSelectTab: (tab: LeftRailTab | null) => void;
  activeBrandKit: BrandKit;
  brandKits: BrandKit[];
  onSelectBrandKit: (id: string) => void;
  onInsertBrandLogo: (variant: 'light' | 'dark') => void;
  onApplyBrandColor: (hex: string) => void;
  onApplyBrandTypography: (scope: 'selected' | 'all') => void;
  onAddBrandText: (role: 'heading' | 'body') => void;
  activeTemplateId?: string;
  catalogEntries: TemplateCatalogEntry[];
  catalogLoading: boolean;
  loadingTemplateId: string | null;
  onSelectCatalogTemplate: (entry: TemplateCatalogEntry) => void;
  onApplyBuiltInTemplate: (tpl: StarterTemplate) => void;
  onAddElement: (item: ElementCatalogItem) => void;
  onAddTextPreset: (variant: 'heading' | 'subheading' | 'body') => void;
  onAddFontPairing: (preset: FontPairingPreset) => void;
  uploads: UploadedAsset[];
  onUploadFiles: (files: FileList | File[], kind: 'upload' | 'logo') => void;
  onInsertAsset: (asset: UploadedAsset) => void;
  onDeleteAsset: (id: string) => void;
  background: PageBackground;
  onUpdateBackground: (patch: Partial<PageBackground>) => void;
  layers: CanvasLayer[];
  selectedIds: string[];
  onSelectLayer: (id: string, additive: boolean) => void;
  onToggleLayerVisible: (id: string) => void;
  onToggleLayerLock: (id: string) => void;
  onRenameLayer: (id: string, name: string) => void;
  onMoveLayerOrder: (id: string, dir: 'up' | 'down') => void;
  onDeleteLayer: (id: string) => void;
}

const RAIL_TABS: { id: LeftRailTab; label: string; icon: typeof LayoutTemplate }[] = [
  { id: 'design', label: 'Design', icon: LayoutTemplate },
  { id: 'brand', label: 'Brand Kit', icon: Sparkles },
  { id: 'elements', label: 'Elements', icon: Shapes },
  { id: 'text', label: 'Text', icon: Type },
  { id: 'uploads', label: 'Uploads', icon: Upload },
  { id: 'background', label: 'Background', icon: Palette },
  { id: 'layers', label: 'Layers', icon: Layers },
];

const DESIGN_CATEGORIES = [
  'All',
  'Social',
  'Thumbnails',
  'Posters',
  'Decks',
  'Quotes',
  'Cards',
] as const;

const DRAWER_PAGE_SIZE = 24;

const ELEMENT_CATEGORIES = [
  'All',
  'Shapes',
  'Lines & Arrows',
  'Icons',
  'Badges & Stickers',
  'Frames',
] as const;

function CatalogTemplateCard({
  entry,
  thumbSrc,
  isActive,
  isLoading,
  onClick,
}: {
  entry: TemplateCatalogEntry;
  thumbSrc: string | null;
  isActive: boolean;
  isLoading: boolean;
  onClick: () => void;
}) {
  const cachedDoc = thumbSrc ? null : getCachedTemplateDocument(entry.id);
  const firstPage = cachedDoc?.pages[0];

  const maxW = 112;
  const maxH = 102;
  const scale = Math.min(maxW / entry.width, maxH / entry.height);
  const frameW = Math.max(44, Math.round(entry.width * scale));
  const frameH = Math.max(36, Math.round(entry.height * scale));
  const bgCss = entry.bgEnd
    ? `linear-gradient(135deg, ${entry.bg ?? '#ffffff'} 0%, ${entry.bgEnd} 100%)`
    : (entry.bg ?? '#f8fafc');
  const accent = entry.accent ?? '#2563eb';
  const ink = entry.ink ?? '#0f172a';
  const swatches = entry.swatches ?? [];

  return (
    <button
      id={`canvas-tpl-${entry.id}`}
      type="button"
      className={`cnv-template-card ${isActive ? 'active' : ''}`}
      onClick={onClick}
      title={`${entry.title} (${entry.width}×${entry.height} · ${entry.source})`}
    >
      <div className="cnv-template-preview">
        {thumbSrc ? (
          <img
            src={thumbSrc}
            alt={entry.title}
            className="cnv-tpl-thumb-img"
            decoding="async"
          />
        ) : firstPage ? (
          <PageThumbnail page={firstPage} maxWidth={112} maxHeight={102} />
        ) : (
          <div
            className="cnv-mini-poster"
            style={{
              width: frameW,
              height: frameH,
              background: bgCss,
              color: ink,
            }}
          >
            <span
              className="cnv-mini-poster-accent"
              style={{ background: accent }}
            />
            <span className="cnv-mini-poster-title">
              {entry.headline || entry.title}
            </span>
            {swatches.length > 0 && (
              <span className="cnv-mini-poster-dots">
                {swatches.map((c, idx) => (
                  <span key={`${c}-${idx}`} style={{ background: c }} />
                ))}
              </span>
            )}
          </div>
        )}

        <span className="cnv-template-source-pill">{entry.source}</span>

        {entry.pageCount && entry.pageCount > 1 && (
          <span className="cnv-template-pages-pill mono">{entry.pageCount}p</span>
        )}

        {isLoading ? (
          <span className="cnv-template-active-dot">
            <Loader2 size={10} className="spin" />
          </span>
        ) : (
          isActive && (
            <span className="cnv-template-active-dot" title="Active template">
              <Check size={10} />
            </span>
          )
        )}
      </div>

      <div className="cnv-template-meta">
        <span className="cnv-template-name">{entry.title}</span>
        <span className="cnv-template-dim mono">
          {entry.width}×{entry.height}
        </span>
      </div>
    </button>
  );
}

export function LeftAssetRail({
  activeTab,
  onSelectTab,
  activeBrandKit,
  brandKits,
  onSelectBrandKit,
  onInsertBrandLogo,
  onApplyBrandColor,
  onApplyBrandTypography,
  onAddBrandText,
  activeTemplateId,
  catalogEntries,
  catalogLoading,
  loadingTemplateId,
  onSelectCatalogTemplate,
  onApplyBuiltInTemplate,
  onAddElement,
  onAddTextPreset,
  onAddFontPairing,
  uploads,
  onUploadFiles,
  onInsertAsset,
  onDeleteAsset,
  background,
  onUpdateBackground,
  layers,
  selectedIds,
  onSelectLayer,
  onToggleLayerVisible,
  onToggleLayerLock,
  onRenameLayer,
  onMoveLayerOrder,
  onDeleteLayer,
}: LeftAssetRailProps) {
  const [tplSearch, setTplSearch] = useState('');
  const [tplCategory, setTplCategory] = useState<string>('All');
  const [tplLimit, setTplLimit] = useState<number>(DRAWER_PAGE_SIZE);
  const [, setThumbTick] = useState(0);
  const [elCategory, setElCategory] = useState<string>('All');
  const [elSearch, setElSearch] = useState('');
  const [dropActive, setDropActive] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    return subscribeThumbCache(() => {
      setThumbTick((t) => t + 1);
    });
  }, []);

  const filteredCatalog = useMemo(
    () =>
      catalogEntries.filter((entry) => {
        const matchesCat = tplCategory === 'All' || entry.category === tplCategory;
        const q = tplSearch.trim().toLowerCase();
        const matchesQuery =
          !q ||
          entry.title.toLowerCase().includes(q) ||
          entry.category.toLowerCase().includes(q) ||
          entry.source.toLowerCase().includes(q) ||
          (entry.tags ?? []).some((tag) => tag.toLowerCase().includes(q));
        return matchesCat && matchesQuery;
      }),
    [catalogEntries, tplCategory, tplSearch],
  );

  const visibleCatalog = useMemo(
    () => filteredCatalog.slice(0, tplLimit),
    [filteredCatalog, tplLimit],
  );

  useEffect(() => {
    if (activeTab !== 'design' || visibleCatalog.length === 0) return;
    void ensureThumbPacksForEntries(visibleCatalog);
  }, [activeTab, visibleCatalog]);

  const filteredElements = ELEMENT_CATALOG.filter((el) => {
    const matchesCat = elCategory === 'All' || el.category === elCategory;
    const q = elSearch.trim().toLowerCase();
    const matchesQuery =
      !q ||
      el.label.toLowerCase().includes(q) ||
      el.category.toLowerCase().includes(q);
    return matchesCat && matchesQuery;
  });

  const reversedLayers = [...layers].reverse();

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDropActive(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      onUploadFiles(e.dataTransfer.files, 'upload');
    }
  };

  const renderLayerIcon = (layer: CanvasLayer) => {
    if (layer.kind === 'text') return <Type size={13} />;
    if (layer.kind === 'image') return <ImageIcon size={13} />;
    return <Shapes size={13} />;
  };

  return (
    <div className="cnv-left-shell">
      <nav className="cnv-icon-rail" aria-label="Canvas tools">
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
              <Icon size={18} strokeWidth={isActive ? 2.2 : 1.85} />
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
              {activeTab === 'layers' && (
                <span className="cnv-count-pill" style={{ marginLeft: 6 }}>
                  {layers.length}
                </span>
              )}
              {activeTab === 'design' && catalogEntries.length > 0 && (
                <span className="cnv-count-pill" style={{ marginLeft: 6 }}>
                  {filteredCatalog.length}
                </span>
              )}
            </span>
            <button
              type="button"
              className="cnv-icon-btn"
              onClick={() => onSelectTab(null)}
              title="Collapse drawer"
              aria-label="Collapse side drawer"
            >
              <ChevronLeft size={15} />
            </button>
          </div>

          <div className="cnv-drawer-scroll">
            {/* DESIGN (TEMPLATES) TAB */}
            {activeTab === 'design' && (
              <div className="cnv-drawer-stack">
                <div className="cnv-search-box">
                  <Search size={13} />
                  <input
                    id="canvas-template-search"
                    type="text"
                    placeholder="Search templates..."
                    value={tplSearch}
                    onChange={(e) => {
                      setTplSearch(e.target.value);
                      setTplLimit(DRAWER_PAGE_SIZE);
                    }}
                  />
                </div>

                <div className="cnv-pill-row">
                  {DESIGN_CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      id={`canvas-cat-${cat.toLowerCase()}`}
                      type="button"
                      className={`cnv-filter-pill ${tplCategory === cat ? 'active' : ''}`}
                      onClick={() => {
                        setTplCategory(cat);
                        setTplLimit(DRAWER_PAGE_SIZE);
                      }}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                {catalogLoading ? (
                  <div className="cnv-empty-hint">
                    <Loader2 size={16} className="spin" style={{ marginBottom: 6 }} />
                    <div>Loading template catalog…</div>
                  </div>
                ) : filteredCatalog.length > 0 ? (
                  <>
                    <div className="cnv-template-grid">
                      {visibleCatalog.map((entry) => (
                        <CatalogTemplateCard
                          key={entry.id}
                          entry={entry}
                          thumbSrc={getCachedTemplateThumb(entry.id)}
                          isActive={activeTemplateId === entry.id}
                          isLoading={loadingTemplateId === entry.id}
                          onClick={() => onSelectCatalogTemplate(entry)}
                        />
                      ))}
                    </div>
                    {visibleCatalog.length < filteredCatalog.length && (
                      <button
                        id="canvas-drawer-load-more"
                        type="button"
                        className="cnv-load-more-btn"
                        onClick={() => setTplLimit((prev) => prev + DRAWER_PAGE_SIZE)}
                      >
                        Show more ({visibleCatalog.length} of {filteredCatalog.length})
                      </button>
                    )}
                  </>
                ) : catalogEntries.length === 0 ? (
                  <div className="cnv-template-grid">
                    {STARTER_TEMPLATES.map((tpl) => (
                      <button
                        key={tpl.id}
                        id={`canvas-tpl-${tpl.id}`}
                        type="button"
                        className={`cnv-template-card ${activeTemplateId === tpl.id ? 'active' : ''}`}
                        onClick={() => onApplyBuiltInTemplate(tpl)}
                      >
                        <div className="cnv-template-preview">
                          <PageThumbnail page={tpl.page} maxWidth={112} maxHeight={106} />
                        </div>
                        <div className="cnv-template-meta">
                          <span className="cnv-template-name">{tpl.name}</span>
                          <span className="cnv-template-dim mono">
                            {tpl.page.width}×{tpl.page.height}
                          </span>
                        </div>
                      </button>
                    ))}
                  </div>
                ) : (
                  <div className="cnv-empty-hint">
                    No templates match “{tplSearch}” in {tplCategory}.
                  </div>
                )}
              </div>
            )}

            {/* BRAND KIT TAB (Synced live with Brain) */}
            {activeTab === 'brand' && (
              <div className="cnv-drawer-stack">
                <div className="cnv-brand-kit-header">
                  <select
                    id="canvas-brand-kit-select"
                    className="cnv-brand-select"
                    aria-label="Active Brand Kit"
                    value={activeBrandKit.id}
                    onChange={(e) => onSelectBrandKit(e.target.value)}
                  >
                    {brandKits.map((kit) => (
                      <option key={kit.id} value={kit.id}>
                        {kit.name}
                      </option>
                    ))}
                  </select>
                  <Link
                    id="canvas-manage-brand-link"
                    to="/brain"
                    className="cnv-brand-edit-link"
                    title="Edit brand kits in Brain"
                  >
                    <span>Brain</span>
                    <ExternalLink size={11} />
                  </Link>
                </div>

                <div className="cnv-section-label">Brand Logos</div>
                <div className="cnv-brand-logo-grid">
                  {(
                    [
                      ['light', 'Light Logo', 'dark-bg'],
                      ['dark', 'Dark Logo', 'light-bg'],
                    ] as const
                  ).map(([variant, label, bgClass]) => {
                    const src = activeBrandKit.logos?.[variant];
                    return (
                      <button
                        key={variant}
                        id={`canvas-insert-logo-${variant}`}
                        type="button"
                        className={`cnv-brand-logo-card ${bgClass}`}
                        disabled={!src}
                        onClick={() => onInsertBrandLogo(variant)}
                        title={
                          src
                            ? `Insert ${label} onto canvas`
                            : `Upload a ${label} in Brain first`
                        }
                      >
                        {src ? (
                          <img src={src} alt={label} />
                        ) : (
                          <span className="cnv-brand-logo-missing">No {label}</span>
                        )}
                        <span className="cnv-brand-logo-cap">{label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="cnv-section-label">
                  Brand Palette{' '}
                  <span style={{ fontWeight: 500, opacity: 0.7 }}>
                    ({selectedIds.length > 0 ? 'Applies to selection' : 'Sets background'})
                  </span>
                </div>
                <div className="cnv-brand-swatch-grid">
                  {(
                    [
                      ['primary', 'Primary', activeBrandKit.primaryColor],
                      ['secondary', 'Secondary', activeBrandKit.secondaryColor],
                      ['accent', 'Accent', activeBrandKit.accentColor],
                      ['background', 'BG', activeBrandKit.surfaceColor],
                      ['text', 'Text', activeBrandKit.textColor],
                    ] as const
                  ).map(([key, label, hex]) => (
                    <button
                      key={key}
                      id={`canvas-brand-swatch-${key}`}
                      type="button"
                      className="cnv-brand-swatch-btn"
                      onClick={() => onApplyBrandColor(hex)}
                      title={`Apply ${label} (${hex})`}
                    >
                      <span
                        className="cnv-brand-swatch-dot"
                        style={{ background: hex }}
                      />
                      <span className="cnv-brand-swatch-lbl">{label}</span>
                      <span className="cnv-brand-swatch-hex mono">{hex}</span>
                    </button>
                  ))}
                </div>

                <div className="cnv-section-label">Brand Typography</div>
                <div className="cnv-brand-type-box">
                  <div
                    className="cnv-brand-type-sample"
                    style={{ fontFamily: activeBrandKit.fonts.heading }}
                  >
                    Heading · {activeBrandKit.name}
                  </div>
                  <div
                    className="cnv-brand-type-body"
                    style={{ fontFamily: activeBrandKit.fonts.body }}
                  >
                    Body text preview paired from your active Brain kit.
                  </div>
                  <div className="cnv-brand-type-actions">
                    <button
                      id="canvas-apply-brand-fonts-btn"
                      type="button"
                      className="cnv-load-more-btn"
                      onClick={() =>
                        onApplyBrandTypography(selectedIds.length > 0 ? 'selected' : 'all')
                      }
                    >
                      {selectedIds.length > 0
                        ? 'Apply Brand Fonts to Selection'
                        : 'Apply Brand Fonts to Page'}
                    </button>
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                      <button
                        id="canvas-add-brand-heading-btn"
                        type="button"
                        className="cnv-filter-pill"
                        onClick={() => onAddBrandText('heading')}
                      >
                        + Brand Heading
                      </button>
                      <button
                        id="canvas-add-brand-body-btn"
                        type="button"
                        className="cnv-filter-pill"
                        onClick={() => onAddBrandText('body')}
                      >
                        + Brand Body
                      </button>
                    </div>
                  </div>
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
                            width="42"
                            height="42"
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
                  <span>Add a little bit of body text</span>
                  <Plus size={14} />
                </button>

                <div className="cnv-section-label">Font Combinations</div>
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
                  onDrop={handleDrop}
                >
                  <ImagePlus size={20} />
                  <strong>Upload images or SVGs</strong>
                  <span>Drag & drop or click · stored in IndexedDB</span>
                </div>

                {uploads.length === 0 ? (
                  <div className="cnv-empty-hint">
                    Uploaded PNGs, JPGs, WebPs, and SVGs stay cached locally across refreshes.
                  </div>
                ) : (
                  <div className="cnv-upload-grid">
                    {uploads.map((asset) => (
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

                <div className="cnv-section-label">Gradients</div>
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

            {/* LAYERS TAB */}
            {activeTab === 'layers' && (
              <div className="cnv-layer-stack">
                {reversedLayers.length === 0 ? (
                  <div className="cnv-empty-hint">
                    No layers on this page yet. Pick a template from Design or add text and elements.
                  </div>
                ) : (
                  reversedLayers.map((layer) => {
                    const isSelected = selectedIds.includes(layer.id);
                    return (
                      <div
                        key={layer.id}
                        className={`cnv-layer-item ${isSelected ? 'active' : ''} ${!layer.visible ? 'dimmed' : ''}`}
                        onClick={(e) =>
                          onSelectLayer(layer.id, e.shiftKey || e.metaKey || e.ctrlKey)
                        }
                      >
                        <span className="cnv-layer-ico">{renderLayerIcon(layer)}</span>

                        {renamingId === layer.id ? (
                          <input
                            className="cnv-layer-rename-input"
                            autoFocus
                            value={layer.name}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => onRenameLayer(layer.id, e.target.value)}
                            onBlur={() => setRenamingId(null)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === 'Escape') {
                                setRenamingId(null);
                              }
                            }}
                          />
                        ) : (
                          <span
                            className="cnv-layer-name"
                            title="Double-click to rename"
                            onDoubleClick={(e) => {
                              e.stopPropagation();
                              setRenamingId(layer.id);
                            }}
                          >
                            {layer.name}
                            {layer.groupId && (
                              <span className="cnv-group-tag" title="Grouped">
                                <Folder size={9} />
                              </span>
                            )}
                          </span>
                        )}

                        <div
                          className="cnv-layer-actions"
                          onClick={(e) => e.stopPropagation()}
                        >
                          <button
                            type="button"
                            className="cnv-icon-btn sm"
                            title="Bring forward"
                            onClick={() => onMoveLayerOrder(layer.id, 'up')}
                          >
                            <ArrowUp size={11} />
                          </button>
                          <button
                            type="button"
                            className="cnv-icon-btn sm"
                            title="Send backward"
                            onClick={() => onMoveLayerOrder(layer.id, 'down')}
                          >
                            <ArrowDown size={11} />
                          </button>
                          <button
                            type="button"
                            className="cnv-icon-btn sm"
                            title={layer.visible ? 'Hide layer' : 'Show layer'}
                            onClick={() => onToggleLayerVisible(layer.id)}
                          >
                            {layer.visible ? <Eye size={11} /> : <EyeOff size={11} />}
                          </button>
                          <button
                            type="button"
                            className="cnv-icon-btn sm"
                            title={layer.locked ? 'Unlock layer' : 'Lock layer'}
                            onClick={() => onToggleLayerLock(layer.id)}
                          >
                            {layer.locked ? <Lock size={11} /> : <Unlock size={11} />}
                          </button>
                          <button
                            type="button"
                            className="cnv-icon-btn sm danger"
                            title="Delete layer"
                            onClick={() => onDeleteLayer(layer.id)}
                          >
                            <Trash2 size={11} />
                          </button>
                        </div>
                      </div>
                    );
                  })
                )}
              </div>
            )}
          </div>
        </aside>
      )}
    </div>
  );
}
