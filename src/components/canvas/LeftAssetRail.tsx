import { memo, useDeferredValue, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import {
  LayoutTemplate,
  Shapes,
  Type,
  Upload,
  Palette,
  Layers,
  Search,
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
  Film,
  Folder,
  Loader2,
  Sparkles,
  ExternalLink,
  MonitorSmartphone,
  Wand2,
  Crown,
  FileText,
  LayoutGrid,
  Pencil,
  PenTool,
  Highlighter,
  Brush,
  Eraser,
  Stamp,
} from 'lucide-react';
import { Link } from 'react-router-dom';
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
import { PageThumbnail, formatMediaTime } from './LayerContent';
import { UPLOAD_ASSET_DRAG_MIME } from './ArtboardStage';
import { TemplateMediaThumb } from './TemplateMediaThumb';
import { QrBarcodePanel } from './QrBarcodePanel';
import { MockupGeneratorPanel } from './MockupGeneratorPanel';
import { SmartTrendsPanel } from './SmartTrendsPanel';
import type {
  SmartTrendAspect,
  SmartTrendTemplateId,
} from './smartTrendTemplates';
import type { SmartPhotoAnalysis } from './smartPhotoAnalyzer';
import type { BackgroundRemovalProgress } from '../../utils/backgroundRemoval';
import { buildShapeInnerSvg } from './shapeSvg';
import { formatBytes } from './canvasStorage';
import {
  CORE_TEMPLATE_CATEGORIES,
  getCachedTemplateDocument,
  type TemplateCatalogEntry,
} from './templateCatalog';
import type {
  CanvasLayer,
  PageBackground,
  StarterTemplate,
  UploadedAsset,
} from './types';
import { useSharedBrandKit } from '../../utils/brandKitStore';
import { LazyStockPhotoPicker } from '../LazyStockPhotoPicker';
import type { StockPhoto } from '../../lib/stockPhotos';
import { TextPresetsPanel } from '../TextPresetsPanel';
import type { TextPreset } from '../../lib/textPresets';
import {
  DEFAULT_DRAW_TOOL_STATE,
  DESIGN_DRAW_PRESETS,
  DRAW_COLOR_SWATCHES,
  type DrawToolState,
} from './drawBrushEngine';
import { LogoArcCreatorPanel } from './LogoArcCreatorPanel';

export type LeftRailTab =
  | 'design'
  | 'trends'
  | 'brand'
  | 'elements'
  | 'photos'
  | 'mockups'
  | 'text'
  | 'logo-creator'
  | 'draw'
  | 'uploads'
  | 'background'
  | 'layers';

interface LeftAssetRailProps {
  activeTab: LeftRailTab | null;
  onSelectTab: (tab: LeftRailTab | null) => void;
  activeTemplateId?: string;
  defaultTemplateCategory?: string;
  defaultTemplateMediaType?: 'all' | 'static' | 'video';
  documentFilterKey?: string;
  onTemplateCategoryChange?: (category: string) => void;
  catalogEntries: TemplateCatalogEntry[];
  catalogLoading: boolean;
  loadingTemplateId: string | null;
  onSelectCatalogTemplate: (entry: TemplateCatalogEntry) => void;
  onApplyBuiltInTemplate: (tpl: StarterTemplate) => void;
  onAddElement: (item: ElementCatalogItem) => void;
  onInsertStockPhoto?: (photo: StockPhoto) => void | Promise<void>;
  onInsertGraphicLayer?: (dataUrl: string, label: string, width: number, height: number) => void;
  onCaptureCurrentCanvas?: () => Promise<HTMLCanvasElement | null>;
  onAddTextPreset: (variant: 'heading' | 'subheading' | 'body') => void;
  onAddFontPairing: (preset: FontPairingPreset) => void;
  onAddStyledTextPreset?: (preset: TextPreset) => void;
  onApplyBrandColor?: (hex: string) => void;
  onApplyBrandFont?: (fontStack: string, role: 'heading' | 'body' | 'mono') => void;
  onApplyBrandTypography?: (
    scope: 'selected' | 'all',
    headingFont: string,
    bodyFont: string,
    kitName: string,
  ) => void;
  onAddBrandText?: (
    role: 'heading' | 'body',
    fontStack: string,
    colorHex: string,
    kitName: string,
  ) => void;
  onInsertBrandLogo?: (dataUrl: string, label: string, opacity?: number) => void;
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
  // Smart Trend Templates props
  activeSmartTrendId?: SmartTrendTemplateId | null;
  smartTrendAspect?: SmartTrendAspect;
  smartTrendAnalysis?: SmartPhotoAnalysis | null;
  smartTrendProgress?: BackgroundRemovalProgress | null;
  onSelectSmartTrendAspect?: (aspect: SmartTrendAspect) => void;
  onApplySmartTrendTemplate?: (
    templateId: SmartTrendTemplateId,
    photoOverride?: File | UploadedAsset,
  ) => void;
  onDropSmartTrendPhoto?: (file: File) => void;
  onSelectSmartTrendUpload?: (asset: UploadedAsset) => void;
  onOpenSmartTrendInspector?: () => void;
  onExportSmartTrendR2Json?: () => void;
  // Vector Draw / Brush tools (ported from /board)
  drawState?: DrawToolState;
  onChangeDrawState?: (patch: Partial<DrawToolState>) => void;
  onDoneDrawing?: () => void;
  // General Logo & Arc Creator
  pageWidth?: number;
  pageHeight?: number;
  onInsertLogoLayers?: (layers: CanvasLayer[], optionalBg?: Partial<PageBackground>) => void;
}

const RAIL_TABS: { id: LeftRailTab; label: string; icon: typeof LayoutTemplate }[] = [
  { id: 'design', label: 'Design', icon: LayoutTemplate },
  { id: 'trends', label: 'Trends', icon: Wand2 },
  { id: 'brand', label: 'Brand', icon: Sparkles },
  { id: 'elements', label: 'Elements', icon: Shapes },
  { id: 'photos', label: 'Photos', icon: ImageIcon },
  { id: 'mockups', label: 'Mockups', icon: MonitorSmartphone },
  { id: 'text', label: 'Text', icon: Type },
  { id: 'logo-creator', label: 'Logo Maker', icon: Stamp },
  { id: 'draw', label: 'Draw', icon: Pencil },
  { id: 'uploads', label: 'Uploads', icon: Upload },
  { id: 'background', label: 'Background', icon: Palette },
  { id: 'layers', label: 'Layers', icon: Layers },
];

const PREFERRED_FORMATS = ['1:1', '4:5', '9:16', '16:9', '5:7', '3:4', '7:4', '2:5', '3:1', '4:1', 'Letter'] as const;
const RAIL_PAGE_SIZE = 24;

const ELEMENT_CATEGORIES = [
  'All',
  'Shapes',
  'Lines & Arrows',
  'Icons',
  'Badges & Stickers',
  'Frames',
] as const;

const CatalogTemplateCard = memo(function CatalogTemplateCard({
  entry,
  isActive,
  isLoading,
  onClick,
}: {
  entry: TemplateCatalogEntry;
  isActive: boolean;
  isLoading: boolean;
  onClick: () => void;
}) {
  const cachedDoc = getCachedTemplateDocument(entry.id);
  const firstPage = cachedDoc?.pages[0];

  return (
    <button
      id={`canvas-tpl-${entry.id}`}
      type="button"
      className={`cnv-template-card ${isActive ? 'active' : ''}`}
      data-category={entry.category}
      data-tier={entry.tier}
      onClick={onClick}
      title={`${entry.title} (${entry.width}×${entry.height} · ${entry.aspectRatio || entry.aspect_ratio})`}
    >
      <div className="cnv-template-preview">
        {firstPage && entry.type !== 'video' ? (
          <PageThumbnail page={firstPage} maxWidth={112} maxHeight={104} />
        ) : (
          <TemplateMediaThumb entry={entry} compact />
        )}

        <span className="cnv-template-source-pill">{entry.aspectRatio || entry.aspect_ratio}</span>

        {entry.tier === 'pro' && (
          <span className="cnv-template-pro-pill" title="Gleedwave Pro template">
            <Crown size={9} />
            <span>Pro</span>
          </span>
        )}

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
});

export function LeftAssetRail({
  activeTab,
  onSelectTab,
  activeTemplateId,
  defaultTemplateCategory,
  defaultTemplateMediaType,
  documentFilterKey,
  onTemplateCategoryChange,
  catalogEntries,
  catalogLoading,
  loadingTemplateId,
  onSelectCatalogTemplate,
  onApplyBuiltInTemplate,
  onAddElement,
  onInsertStockPhoto,
  onInsertGraphicLayer,
  onCaptureCurrentCanvas,
  onAddTextPreset,
  onAddFontPairing,
  onAddStyledTextPreset,
  onApplyBrandColor,
  onApplyBrandFont,
  onApplyBrandTypography,
  onAddBrandText,
  onInsertBrandLogo,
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
  activeSmartTrendId = null,
  smartTrendAspect = '4:5',
  smartTrendAnalysis = null,
  smartTrendProgress = null,
  onSelectSmartTrendAspect,
  onApplySmartTrendTemplate,
  onDropSmartTrendPhoto,
  onSelectSmartTrendUpload,
  onOpenSmartTrendInspector,
  onExportSmartTrendR2Json,
  drawState = DEFAULT_DRAW_TOOL_STATE,
  onChangeDrawState,
  onDoneDrawing,
  pageWidth = 1080,
  pageHeight = 1080,
  onInsertLogoLayers,
}: LeftAssetRailProps) {
  const { collection, activeKit, selectKit } = useSharedBrandKit();
  const [tplSearch, setTplSearch] = useState('');
  const deferredSearch = useDeferredValue(tplSearch);
  const [tplCategory, setTplCategory] = useState<string>(
    () => defaultTemplateCategory || 'All',
  );
  const [tplFormat, setTplFormat] = useState<string>('All');
  const [tplType, setTplType] = useState<'all' | 'static' | 'video'>(
    () => defaultTemplateMediaType || 'all',
  );
  const [tplTier, setTplTier] = useState<'all' | 'free' | 'pro'>('all');
  const [tplVisibleCount, setTplVisibleCount] = useState<number>(RAIL_PAGE_SIZE);
  const userOverrodeCatRef = useRef(false);
  const lastDocFilterKeyRef = useRef<string | undefined>(documentFilterKey);

  // Sync Design panel filter when the active document's category resolves or changes
  useEffect(() => {
    if (lastDocFilterKeyRef.current !== documentFilterKey) {
      lastDocFilterKeyRef.current = documentFilterKey;
      userOverrodeCatRef.current = false;
    }
    if (!userOverrodeCatRef.current && defaultTemplateCategory) {
      setTplCategory(defaultTemplateCategory);
      setTplVisibleCount(RAIL_PAGE_SIZE);
    }
  }, [defaultTemplateCategory, documentFilterKey]);

  useEffect(() => {
    if (!userOverrodeCatRef.current && defaultTemplateMediaType) {
      setTplType(defaultTemplateMediaType);
    }
  }, [defaultTemplateMediaType, documentFilterKey]);

  const [elCategory, setElCategory] = useState<string>('All');
  const [elSearch, setElSearch] = useState('');
  const [dropActive, setDropActive] = useState(false);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);

  const { designCategories, designFormats, designCategoryCounts } = useMemo(() => {
    const presentSet = new Set<string>();
    const formatSet = new Set<string>();
    const counts = new Map<string, number>();
    for (const entry of catalogEntries) {
      presentSet.add(entry.category);
      counts.set(entry.category, (counts.get(entry.category) ?? 0) + 1);
      const ratio = entry.aspectRatio || entry.aspect_ratio;
      if (ratio) formatSet.add(ratio);
    }
    counts.set('All', catalogEntries.length);
    const corePresent = CORE_TEMPLATE_CATEGORIES.filter((c) => presentSet.has(c));
    const extras = [...presentSet]
      .filter((c) => c !== 'All' && !(CORE_TEMPLATE_CATEGORIES as readonly string[]).includes(c))
      .sort();
    const cats = ['All', ...(corePresent.length > 0 ? corePresent : CORE_TEMPLATE_CATEGORIES), ...extras];

    const fmts = [
      'All',
      ...PREFERRED_FORMATS.filter((f) => formatSet.has(f)),
      ...[...formatSet].filter((f) => !(PREFERRED_FORMATS as readonly string[]).includes(f)).sort(),
    ];
    return { designCategories: cats, designFormats: fmts, designCategoryCounts: counts };
  }, [catalogEntries]);

  const filteredCatalog = useMemo(
    () => {
      const q = deferredSearch.trim().toLowerCase();
      return catalogEntries.filter((entry) => {
        const matchesCat =
          tplCategory === 'All' ||
          entry.category === tplCategory ||
          entry.legacyCategory === tplCategory;
        const ratio = entry.aspectRatio || entry.aspect_ratio;
        const matchesFmt =
          tplFormat === 'All' ||
          ratio.toLowerCase() === tplFormat.toLowerCase();
        const matchesType = tplType === 'all' || entry.type === tplType;
        const matchesTier = tplTier === 'all' || entry.tier === tplTier;
        const matchesQuery =
          !q ||
          entry.title.toLowerCase().includes(q) ||
          entry.category.toLowerCase().includes(q) ||
          entry.source.toLowerCase().includes(q) ||
          ratio.toLowerCase().includes(q) ||
          (entry.tags ?? []).some((tag) => tag.toLowerCase().includes(q));
        return matchesCat && matchesFmt && matchesType && matchesTier && matchesQuery;
      });
    },
    [catalogEntries, tplCategory, tplFormat, tplType, tplTier, deferredSearch],
  );

  const paginatedCatalog = useMemo(
    () => filteredCatalog.slice(0, tplVisibleCount),
    [filteredCatalog, tplVisibleCount],
  );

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
    if (layer.kind === 'video') return <Film size={13} />;
    return <Shapes size={13} />;
  };

  return (
    <div className="cnv-left-shell">
      <nav className="cnv-icon-rail" aria-label="Design tools">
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
            {/* SMART TRENDS (1-CLICK AI TEMPLATES) TAB */}
            {activeTab === 'trends' && (
              <SmartTrendsPanel
                activeTemplateId={activeSmartTrendId}
                activeAspect={smartTrendAspect}
                activeAnalysis={smartTrendAnalysis}
                analyzingProgress={smartTrendProgress}
                uploads={uploads}
                onSelectAspect={(aspect) => onSelectSmartTrendAspect?.(aspect)}
                onApplyTemplate={(tplId, photoOverride) =>
                  onApplySmartTrendTemplate?.(tplId, photoOverride)
                }
                onDropPhoto={(file) => onDropSmartTrendPhoto?.(file)}
                onSelectUploadPhoto={(asset) => onSelectSmartTrendUpload?.(asset)}
                onOpenInspector={() => onOpenSmartTrendInspector?.()}
                onExportR2Json={() => onExportSmartTrendR2Json?.()}
              />
            )}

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
                      setTplVisibleCount(RAIL_PAGE_SIZE);
                    }}
                  />
                </div>

                <div className="cnv-pill-row" role="tablist" aria-label="Template categories">
                  {designCategories.map((cat) => {
                    const slug = cat.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
                    const CatIcon =
                      cat === 'All'
                        ? LayoutTemplate
                        : cat === 'Logos'
                          ? Sparkles
                          : cat === 'Flyers & Signs' || cat === 'Flyer / Poster' || cat === 'Resume / CV'
                            ? FileText
                            : cat === 'Collages'
                              ? LayoutGrid
                              : cat === 'YouTube Thumbnail'
                                ? Film
                                : cat === 'Instagram Post' || cat === 'Instagram/TikTok Story'
                                  ? ImageIcon
                                  : Shapes;
                    const count = designCategoryCounts.get(cat);
                    return (
                      <button
                        key={cat}
                        id={`canvas-cat-${slug}`}
                        type="button"
                        role="tab"
                        aria-selected={tplCategory === cat}
                        data-category={cat}
                        className={`cnv-filter-pill ${tplCategory === cat ? 'active' : ''}`}
                        onClick={() => {
                          userOverrodeCatRef.current = true;
                          setTplCategory(cat);
                          setTplVisibleCount(RAIL_PAGE_SIZE);
                          onTemplateCategoryChange?.(cat);
                        }}
                      >
                        <CatIcon size={12} aria-hidden="true" />
                        <span>{cat}</span>
                        {typeof count === 'number' && count > 0 && (
                          <span className="cnv-filter-pill-count">({count})</span>
                        )}
                      </button>
                    );
                  })}
                </div>

                <div className="cnv-tier-filter-row" role="group" aria-label="Filter templates by tier">
                  {(
                    [
                      ['all', 'All'],
                      ['free', 'Free'],
                      ['pro', 'Pro'],
                    ] as const
                  ).map(([tierVal, label]) => (
                    <button
                      key={tierVal}
                      id={`canvas-rail-tier-${tierVal}`}
                      type="button"
                      className={`cnv-tier-pill ${tplTier === tierVal ? 'active' : ''}`}
                      onClick={() => {
                        setTplTier(tierVal);
                        setTplVisibleCount(RAIL_PAGE_SIZE);
                      }}
                    >
                      {tierVal === 'pro' && <Crown size={11} />}
                      <span>{label}</span>
                    </button>
                  ))}
                </div>

                <div className="cnv-rail-filter-pair">
                  <select
                    aria-label="Filter format"
                    className="cnv-mini-select"
                    value={tplFormat}
                    onChange={(e) => {
                      setTplFormat(e.target.value);
                      setTplVisibleCount(RAIL_PAGE_SIZE);
                    }}
                  >
                    {designFormats.map((f) => (
                      <option key={f} value={f}>
                        {f === 'All' ? 'Format: All' : f}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Filter media type"
                    className="cnv-mini-select"
                    value={tplType}
                    onChange={(e) => {
                      userOverrodeCatRef.current = true;
                      setTplType(e.target.value as 'all' | 'static' | 'video');
                      setTplVisibleCount(RAIL_PAGE_SIZE);
                    }}
                  >
                    <option value="all">All Types</option>
                    <option value="static">Static</option>
                    <option value="video">Video</option>
                  </select>
                </div>

                {catalogLoading ? (
                  <div className="cnv-empty-hint">
                    <Loader2 size={16} className="spin" style={{ marginBottom: 6 }} />
                    <div>Loading R2 template catalog…</div>
                  </div>
                ) : filteredCatalog.length > 0 ? (
                  <>
                    <div className="cnv-template-grid">
                      {paginatedCatalog.map((entry) => (
                        <CatalogTemplateCard
                          key={entry.id}
                          entry={entry}
                          isActive={activeTemplateId === entry.id}
                          isLoading={loadingTemplateId === entry.id}
                          onClick={() => onSelectCatalogTemplate(entry)}
                        />
                      ))}
                    </div>
                    {paginatedCatalog.length < filteredCatalog.length && (
                      <button
                        id="canvas-rail-load-more"
                        type="button"
                        className="cnv-load-more-btn"
                        onClick={() => setTplVisibleCount((n) => n + RAIL_PAGE_SIZE)}
                      >
                        Load more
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

            {/* ELEMENTS TAB */}
            {activeTab === 'elements' && (
              <div className="cnv-drawer-stack">
                {onInsertGraphicLayer && (
                  <QrBarcodePanel onInsertVectorLayer={onInsertGraphicLayer} />
                )}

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

            {/* MOCKUPS TAB */}
            {activeTab === 'mockups' &&
              onCaptureCurrentCanvas &&
              onInsertGraphicLayer && (
                <MockupGeneratorPanel
                  onCaptureCurrentCanvas={onCaptureCurrentCanvas}
                  onInsertMockupToCanvas={onInsertGraphicLayer}
                />
              )}

            {/* PHOTOS TAB (Shared Open-Source Photo Library) */}
            {activeTab === 'photos' && onInsertStockPhoto && (
              <div style={{ height: '100%', minHeight: 420, display: 'flex', flexDirection: 'column' }}>
                <LazyStockPhotoPicker
                  variant="embedded"
                  draggable
                  onSelectPhoto={onInsertStockPhoto}
                />
              </div>
            )}

            {/* TEXT TAB */}
            {activeTab === 'text' && (
              <div className="cnv-drawer-stack" style={{ height: '100%' }}>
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
                {FONT_PAIRING_CALLOUTS.length > 0 && !onAddStyledTextPreset && (
                  <div className="cnv-pair-list">
                    {FONT_PAIRING_CALLOUTS.map((pair) => (
                      <button
                        key={pair.id}
                        type="button"
                        className="cnv-pair-card"
                        onClick={() => onAddFontPairing(pair)}
                      >
                        <span>{pair.title}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* UPLOADS TAB */}
            {activeTab === 'uploads' && (
              <div className="cnv-drawer-stack">
                <input
                  ref={uploadInputRef}
                  id="canvas-upload-file-input"
                  type="file"
                  accept="image/*,video/*,.svg"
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
                  <strong>Upload images, videos, or SVGs</strong>
                  <span>Drag &amp; drop or click · stored locally</span>
                </div>

                {uploads.length === 0 ? (
                  <div className="cnv-empty-hint">
                    Uploaded PNGs, JPGs, WebPs, SVGs, and MP4/WebM clips stay cached locally across refreshes.
                  </div>
                ) : (
                  <div className="cnv-upload-grid">
                    {uploads.map((asset) => {
                      const isVideo =
                        asset.mediaType === 'video' || asset.mimeType.startsWith('video/');
                      return (
                        <div
                          key={asset.id}
                          className="cnv-upload-card"
                          draggable
                          onDragStart={(e) => {
                            e.dataTransfer.setData(UPLOAD_ASSET_DRAG_MIME, asset.id);
                            e.dataTransfer.effectAllowed = 'copy';
                          }}
                        >
                          <button
                            type="button"
                            className="cnv-upload-thumb-btn"
                            onClick={() => onInsertAsset(asset)}
                            title={`Insert ${asset.name}`}
                          >
                            {isVideo ? (
                              asset.posterDataUrl ? (
                                <img src={asset.posterDataUrl} alt={asset.name} />
                              ) : (
                                <video
                                  src={asset.dataUrl}
                                  muted
                                  playsInline
                                  preload="metadata"
                                  crossOrigin="anonymous"
                                />
                              )
                            ) : (
                              <img src={asset.dataUrl} alt={asset.name} />
                            )}
                            {isVideo && (
                              <span className="cnv-upload-video-badge mono">
                                <Film size={10} />
                                {asset.durationSec && asset.durationSec > 0
                                  ? formatMediaTime(asset.durationSec)
                                  : 'Video'}
                              </span>
                            )}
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
                      );
                    })}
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

            {/* PINNED BRAND KIT TAB */}
            {activeTab === 'brand' && activeKit && (
              <div className="cnv-drawer-stack">
                <div className="cnv-brand-head-card">
                  <div style={{ flex: 1, minWidth: 0 }}>
                    {collection.kits.length > 1 ? (
                      <select
                        id="canvas-brand-kit-select"
                        className="cnv-brand-select"
                        aria-label="Active Brand Kit"
                        value={activeKit.id}
                        onChange={(e) => selectKit(e.target.value)}
                      >
                        {collection.kits.map((kit) => (
                          <option key={kit.id} value={kit.id}>
                            {kit.name}
                          </option>
                        ))}
                      </select>
                    ) : (
                      <div className="cnv-brand-kit-name">{activeKit.name}</div>
                    )}
                    <div className="cnv-brand-kit-sub">
                      Click any swatch, font, or logo to apply in one click.
                    </div>
                  </div>
                  <Link
                    id="canvas-manage-brand-link"
                    to="/brand-kit"
                    className="cnv-brand-edit-link"
                    title="Edit Brand Kit"
                  >
                    Edit <ExternalLink size={11} />
                  </Link>
                </div>

                <div className="cnv-drawer-section">
                  <div className="cnv-section-cap">Brand Colors</div>
                  <div className="cnv-brand-swatches">
                    {[
                      { label: 'Primary', hex: activeKit.colors.primary },
                      { label: 'Secondary', hex: activeKit.colors.secondary },
                      { label: 'Accent', hex: activeKit.colors.accent },
                      ...activeKit.colors.neutrals.map((hex, i) => ({
                        label: `Neutral ${i + 1}`,
                        hex,
                      })),
                    ].map((sw) => (
                      <button
                        key={`${sw.label}-${sw.hex}`}
                        type="button"
                        className="cnv-brand-swatch-btn"
                        title={`Apply ${sw.label} (${sw.hex})`}
                        onClick={() => onApplyBrandColor?.(sw.hex)}
                      >
                        <span className="cnv-brand-dot" style={{ background: sw.hex }} />
                        <span>{sw.label}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="cnv-drawer-section">
                  <div className="cnv-section-cap">Brand Typography</div>
                  <div className="cnv-brand-font-list">
                    {(
                      [
                        ['heading', 'Heading Font', activeKit.fonts.heading],
                        ['body', 'Body Font', activeKit.fonts.body],
                        ['mono', 'Mono / Caption', activeKit.fonts.mono],
                      ] as const
                    ).map(([role, label, stack]) => (
                      <button
                        key={role}
                        type="button"
                        className="cnv-brand-font-btn"
                        onClick={() => onApplyBrandFont?.(stack, role)}
                      >
                        <span className="cnv-brand-font-role">{label}</span>
                        <span className="cnv-brand-font-sample" style={{ fontFamily: stack }}>
                          {stack.split(',')[0]?.replace(/"/g, '') || label}
                        </span>
                      </button>
                    ))}
                  </div>
                  {onApplyBrandTypography && (
                    <button
                      id="canvas-apply-brand-fonts-btn"
                      type="button"
                      className="cnv-load-more-btn"
                      style={{ marginTop: 6 }}
                      onClick={() =>
                        onApplyBrandTypography(
                          selectedIds.length > 0 ? 'selected' : 'all',
                          activeKit.fonts.heading,
                          activeKit.fonts.body,
                          activeKit.name,
                        )
                      }
                    >
                      {selectedIds.length > 0
                        ? 'Apply Brand Fonts to Selection'
                        : 'Apply Brand Fonts to Page'}
                    </button>
                  )}
                  {onAddBrandText && (
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginTop: 6 }}>
                      <button
                        id="canvas-add-brand-heading-btn"
                        type="button"
                        className="cnv-filter-pill"
                        onClick={() =>
                          onAddBrandText(
                            'heading',
                            activeKit.fonts.heading,
                            activeKit.colors.primary,
                            activeKit.name,
                          )
                        }
                      >
                        + Brand Heading
                      </button>
                      <button
                        id="canvas-add-brand-body-btn"
                        type="button"
                        className="cnv-filter-pill"
                        onClick={() =>
                          onAddBrandText(
                            'body',
                            activeKit.fonts.body,
                            activeKit.colors.secondary,
                            activeKit.name,
                          )
                        }
                      >
                        + Brand Body
                      </button>
                    </div>
                  )}
                </div>

                <div className="cnv-drawer-section">
                  <div className="cnv-section-cap">Logos &amp; Watermark</div>
                  <div className="cnv-brand-assets-grid">
                    {(
                      [
                        ['Logo (Light)', activeKit.assets.logoLight, '#0f172a', '#e2e8f0', 1],
                        ['Logo (Dark)', activeKit.assets.logoDark, '#f8fafc', '#334155', 1],
                        [
                          'Watermark',
                          activeKit.assets.watermark,
                          '#1e293b',
                          '#e2e8f0',
                          activeKit.watermarkDefaults.opacity,
                        ],
                      ] as const
                    ).map(([label, url, bg, fg, opacity]) => (
                      <button
                        key={label}
                        type="button"
                        className="cnv-brand-logo-tile"
                        style={{ background: bg, color: fg }}
                        disabled={!url}
                        onClick={() => {
                          if (url) onInsertBrandLogo?.(url, `${activeKit.name} ${label}`, opacity);
                        }}
                      >
                        {url ? (
                          <img src={url} alt={label} className="cnv-brand-logo-img" />
                        ) : (
                          <span className="cnv-brand-logo-empty" style={{ color: fg }}>
                            {label} (Upload in Brand Kit)
                          </span>
                        )}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {/* DRAW TAB (Vector Brushes ported from /board) */}
            {activeTab === 'draw' && (
              <div className="cnv-draw-panel" data-testid="left-draw-panel">
                <div className="cnv-drawer-section">
                  <div className="cnv-section-cap">Brush &amp; Pen Tools</div>
                  <div className="cnv-draw-tool-grid" role="radiogroup" aria-label="Drawing brushes">
                    {DESIGN_DRAW_PRESETS.map((preset) => {
                      const active = drawState.toolId === preset.id;
                      const Icon =
                        preset.id === 'pen'
                          ? PenTool
                          : preset.id === 'fineliner'
                            ? Pencil
                            : preset.id === 'highlighter'
                              ? Highlighter
                              : preset.id === 'eraser'
                                ? Eraser
                                : Brush;
                      return (
                        <button
                          key={preset.id}
                          id={`canvas-draw-tool-${preset.id}`}
                          type="button"
                          role="radio"
                          aria-checked={active}
                          className={`cnv-draw-tool-card${active ? ' active' : ''}`}
                          title={preset.description}
                          onClick={() =>
                            onChangeDrawState?.({
                              toolId: preset.id,
                              size: preset.defaultSize,
                              opacity: preset.defaultOpacity,
                              smoothing: preset.defaultSmoothing,
                            })
                          }
                        >
                          <Icon size={15} />
                          <span className="cnv-draw-tool-label">{preset.label}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {drawState.toolId !== 'eraser' && (
                  <div className="cnv-drawer-section">
                    <div className="cnv-section-cap">Stroke Color</div>
                    <div className="cnv-draw-color-row">
                      <label className="cnv-draw-color-picker" title="Custom stroke color">
                        <span
                          className="cnv-color-dot"
                          style={{ background: drawState.color }}
                        />
                        <input
                          id="canvas-draw-color-input"
                          type="color"
                          value={drawState.color}
                          onChange={(e) => onChangeDrawState?.({ color: e.target.value })}
                          aria-label="Brush color"
                        />
                      </label>
                      <div className="cnv-draw-swatches">
                        {DRAW_COLOR_SWATCHES.map((hex) => (
                          <button
                            key={hex}
                            type="button"
                            className={`cnv-draw-swatch${drawState.color.toLowerCase() === hex ? ' active' : ''}`}
                            style={{ background: hex }}
                            title={hex}
                            aria-label={`Color ${hex}`}
                            onClick={() => onChangeDrawState?.({ color: hex })}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                <div className="cnv-drawer-section">
                  <div className="cnv-section-cap">Stroke Settings</div>
                  <label className="cnv-slider-row">
                    <div className="cnv-slider-head">
                      <span>{drawState.toolId === 'eraser' ? 'Eraser Radius' : 'Stroke Size'}</span>
                      <span className="mono">{Math.round(drawState.size)}px</span>
                    </div>
                    <input
                      id="canvas-draw-size-slider"
                      type="range"
                      min={1}
                      max={80}
                      step={1}
                      value={Math.round(drawState.size)}
                      onChange={(e) => onChangeDrawState?.({ size: Number(e.target.value) })}
                    />
                  </label>

                  {drawState.toolId !== 'eraser' && (
                    <>
                      <label className="cnv-slider-row" style={{ marginTop: 10 }}>
                        <div className="cnv-slider-head">
                          <span>Opacity</span>
                          <span className="mono">{Math.round(drawState.opacity * 100)}%</span>
                        </div>
                        <input
                          id="canvas-draw-opacity-slider"
                          type="range"
                          min={0.1}
                          max={1}
                          step={0.05}
                          value={drawState.opacity}
                          onChange={(e) => onChangeDrawState?.({ opacity: Number(e.target.value) })}
                        />
                      </label>

                      <label className="cnv-slider-row" style={{ marginTop: 10 }}>
                        <div className="cnv-slider-head">
                          <span>Smoothing</span>
                          <span className="mono">{Math.round(drawState.smoothing * 100)}%</span>
                        </div>
                        <input
                          id="canvas-draw-smoothing-slider"
                          type="range"
                          min={0}
                          max={1}
                          step={0.05}
                          value={drawState.smoothing}
                          onChange={(e) =>
                            onChangeDrawState?.({ smoothing: Number(e.target.value) })
                          }
                        />
                      </label>

                      <label className="cnv-draw-snap-toggle" style={{ marginTop: 12 }}>
                        <input
                          id="canvas-draw-shape-snap"
                          type="checkbox"
                          checked={drawState.shapeSnap}
                          onChange={(e) => onChangeDrawState?.({ shapeSnap: e.target.checked })}
                        />
                        <span>Shape-Snap (lines, circles, rectangles)</span>
                      </label>
                    </>
                  )}
                </div>

                <div className="cnv-drawer-section">
                  <p className="cnv-draw-hint">
                    Draw directly on the canvas. Each stroke saves as a crisp, recolorable vector
                    layer that exports at 2160×2160 PNG or SVG.
                  </p>
                  {onDoneDrawing && (
                    <button
                      id="canvas-draw-done-btn"
                      type="button"
                      className="cnv-draw-done-btn"
                      onClick={onDoneDrawing}
                    >
                      Done Drawing (Select Mode)
                    </button>
                  )}
                </div>
              </div>
            )}

            {/* LOGO & ARC CREATOR TAB */}
            {activeTab === 'logo-creator' && onInsertLogoLayers && (
              <LogoArcCreatorPanel
                pageWidth={pageWidth}
                pageHeight={pageHeight}
                currentBackground={background}
                onInsertLogoLayers={onInsertLogoLayers}
              />
            )}
          </div>
        </aside>
      )}
    </div>
  );
}
