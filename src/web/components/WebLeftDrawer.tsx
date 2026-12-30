import { useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  BarChart3,
  BookOpen,
  Briefcase,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Eye,
  EyeOff,
  FilePlus2,
  GripVertical,
  Layers,
  LayoutGrid,
  Lock,
  Moon,
  Plus,
  Search,
  ShoppingBag,
  Sparkles,
  Sun,
  Trash2,
  Unlock,
  Upload,
  X,
} from 'lucide-react';
import {
  PHOTO_LIBRARY_CATEGORIES,
  PHOTO_STARTER_LIBRARY,
  type PhotoLibraryCategory,
} from '../../photo/photoLibrary';
import { WEB_COMPONENT_PRESETS } from '../sectionPresets';
import { WEB_TEMPLATES_CATALOG } from '../templateClient';
import {
  WEB_TEMPLATE_CATEGORIES,
  type WebPage,
  type WebRailTab,
  type WebSection,
  type WebTemplateCatalogEntry,
  type WebTemplateCategory,
} from '../types';

function TemplateCategoryIcon({ cat }: { cat: 'All' | WebTemplateCategory }) {
  switch (cat) {
    case 'SaaS':
      return <Sparkles size={12} />;
    case 'Dashboard':
      return <BarChart3 size={12} />;
    case 'Portfolio':
      return <Briefcase size={12} />;
    case 'E-Commerce':
      return <ShoppingBag size={12} />;
    case 'Docs':
      return <BookOpen size={12} />;
    case 'Waitlist':
      return <Clock size={12} />;
    default:
      return <LayoutGrid size={12} />;
  }
}

interface WebLeftDrawerProps {
  open: boolean;
  activeTab: WebRailTab;
  onClose: () => void;
  activeTemplateId: string;
  loadingTemplateId: string | null;
  onSelectTemplate: (entry: WebTemplateCatalogEntry) => void;
  pages: WebPage[];
  activePage: WebPage;
  selectedSectionId: string | null;
  onSelectSection: (sectionId: string) => void;
  onReorderSections: (fromIdx: number, toIdx: number) => void;
  onToggleSectionVisible: (sectionId: string) => void;
  onToggleSectionLock: (sectionId: string) => void;
  onDuplicateSection: (sectionId: string) => void;
  onDeleteSection: (sectionId: string) => void;
  onInsertComponent: (presetId: string) => void;
  onSelectPage: (pageId: string) => void;
  onAddPage: () => void;
  onRenamePage: (pageId: string, name: string) => void;
  onDuplicatePage: (pageId: string) => void;
  onDeletePage: (pageId: string) => void;
  onReorderPages: (fromIdx: number, toIdx: number) => void;
  onApplyAssetImage: (url: string, label: string) => void;
  customCss: string;
  onChangeCustomCss: (css: string) => void;
  onOpenCodeView: () => void;
  aiHistory: string[];
  onQuickAiPrompt: (prompt: string) => void;
}

const AI_QUICK_PROMPTS = [
  'Add a testimonials marquee with customer logo cards',
  'Add a 3-tier SaaS pricing table with Pro badge',
  'Add a dark emerald fintech hero with gradient glow',
  'Add an FAQ accordion section for enterprise buyers',
  'Add a clean split contact form with email capture',
];

export function WebLeftDrawer({
  open,
  activeTab,
  onClose,
  activeTemplateId,
  loadingTemplateId,
  onSelectTemplate,
  pages,
  activePage,
  selectedSectionId,
  onSelectSection,
  onReorderSections,
  onToggleSectionVisible,
  onToggleSectionLock,
  onDuplicateSection,
  onDeleteSection,
  onInsertComponent,
  onSelectPage,
  onAddPage,
  onRenamePage,
  onDuplicatePage,
  onDeletePage,
  onReorderPages,
  onApplyAssetImage,
  customCss,
  onChangeCustomCss,
  onOpenCodeView,
  aiHistory,
  onQuickAiPrompt,
}: WebLeftDrawerProps) {
  const [templateQuery, setTemplateQuery] = useState('');
  const [templateCat, setTemplateCat] = useState<'All' | WebTemplateCategory>('All');
  const [templateTheme, setTemplateTheme] = useState<'all' | 'dark' | 'light'>('all');
  const [layersOpen, setLayersOpen] = useState(true);
  const [dragIdx, setDragIdx] = useState<number | null>(null);
  const [assetQuery, setAssetQuery] = useState('');
  const [assetCat, setAssetCat] = useState<'All' | PhotoLibraryCategory>('All');
  const [uploadedAssets, setUploadedAssets] = useState<Array<{ id: string; title: string; url: string }>>([]);
  const [editingPageId, setEditingPageId] = useState<string | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  const filteredTemplates = useMemo(() => {
    const q = templateQuery.trim().toLowerCase();
    return WEB_TEMPLATES_CATALOG.filter((tpl) => {
      if (templateCat !== 'All' && tpl.category !== templateCat) return false;
      if (templateTheme !== 'all' && tpl.theme !== templateTheme) return false;
      if (!q) return true;
      return (
        tpl.name.toLowerCase().includes(q) ||
        tpl.category.toLowerCase().includes(q) ||
        tpl.tagline.toLowerCase().includes(q)
      );
    });
  }, [templateQuery, templateCat, templateTheme]);

  const filteredPhotos = useMemo(() => {
    const q = assetQuery.trim().toLowerCase();
    return PHOTO_STARTER_LIBRARY.filter((p) => {
      if (assetCat !== 'All' && p.category !== assetCat) return false;
      if (!q) return true;
      return (
        p.title.toLowerCase().includes(q) ||
        p.category.toLowerCase().includes(q) ||
        p.tags.some((t) => t.toLowerCase().includes(q))
      );
    }).slice(0, 36);
  }, [assetQuery, assetCat]);

  const handleUploadAsset = (file: File) => {
    const url = URL.createObjectURL(file);
    setUploadedAssets((prev) => [
      { id: `up-${Date.now()}`, title: file.name, url },
      ...prev,
    ]);
    onApplyAssetImage(url, file.name);
  };

  if (!open) return null;

  return (
    <aside
      id="web-left-drawer"
      className="web-left-drawer"
      aria-label="Web Builder Left Drawer"
    >
      {/* ===================== TEMPLATES + PAGE LAYERS ===================== */}
      {activeTab === 'templates' && (
        <div className="web-drawer-split">
          <div className="web-drawer-top">
            <div className="web-drawer-head">
              <h2>Website Templates</h2>
              <span className="web-count-badge">{filteredTemplates.length}</span>
              <button
                type="button"
                className="web-icon-btn"
                aria-label="Close drawer"
                onClick={onClose}
              >
                <X size={14} />
              </button>
            </div>

            <div className="web-tpl-controls">
              <div className="web-search-box">
                <Search size={13} />
                <input
                  id="web-template-search"
                  type="search"
                  placeholder="Search 24 templates..."
                  value={templateQuery}
                  onChange={(e) => setTemplateQuery(e.target.value)}
                />
              </div>

              <div
                className="web-theme-filter"
                role="group"
                aria-label="Filter templates by theme"
              >
                <button
                  id="web-tpl-theme-all"
                  type="button"
                  className={`web-theme-filter-btn ${templateTheme === 'all' ? 'active' : ''}`}
                  aria-pressed={templateTheme === 'all'}
                  onClick={() => setTemplateTheme('all')}
                >
                  All
                </button>
                <button
                  id="web-tpl-theme-dark"
                  type="button"
                  className={`web-theme-filter-btn ${templateTheme === 'dark' ? 'active' : ''}`}
                  aria-pressed={templateTheme === 'dark'}
                  onClick={() => setTemplateTheme('dark')}
                >
                  <Moon size={11} />
                  <span>Dark</span>
                </button>
                <button
                  id="web-tpl-theme-light"
                  type="button"
                  className={`web-theme-filter-btn ${templateTheme === 'light' ? 'active' : ''}`}
                  aria-pressed={templateTheme === 'light'}
                  onClick={() => setTemplateTheme('light')}
                >
                  <Sun size={11} />
                  <span>Light</span>
                </button>
              </div>
            </div>

            <div className="web-cat-pills" role="tablist" aria-label="Template categories">
              {WEB_TEMPLATE_CATEGORIES.map((cat) => (
                <button
                  key={cat}
                  id={`web-tpl-cat-${cat.toLowerCase().replace(/[^a-z0-9]/g, '-')}`}
                  type="button"
                  role="tab"
                  aria-selected={templateCat === cat}
                  className={`web-cat-pill ${templateCat === cat ? 'active' : ''}`}
                  onClick={() => setTemplateCat(cat)}
                >
                  <TemplateCategoryIcon cat={cat} />
                  <span>{cat}</span>
                </button>
              ))}
            </div>

            <div className="web-tpl-grid" id="web-template-gallery">
              {filteredTemplates.map((tpl) => {
                const isActive = activeTemplateId === tpl.id;
                const isLoading = loadingTemplateId === tpl.id;
                return (
                  <button
                    key={tpl.id}
                    id={`web-tpl-card-${tpl.id}`}
                    type="button"
                    data-theme-variant={tpl.theme}
                    data-category={tpl.category}
                    className={`web-tpl-card ${isActive ? 'active' : ''}`}
                    title={`${tpl.name} — ${tpl.tagline}`}
                    onClick={() => onSelectTemplate(tpl)}
                  >
                    <div className="web-tpl-thumb">
                      <img
                        src={tpl.thumbnailUrl}
                        alt={tpl.name}
                        loading="lazy"
                        crossOrigin="anonymous"
                      />
                      <span className={`web-tpl-theme-pill ${tpl.theme}`}>
                        {tpl.theme === 'dark' ? 'Dark' : 'Light'}
                      </span>
                      {isLoading && <span className="web-tpl-loading">Loading…</span>}
                    </div>
                    <div className="web-tpl-meta">
                      <span className="web-tpl-name">{tpl.name}</span>
                      <span className="web-tpl-cat">{tpl.category}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Collapsible Page Layers Tree */}
          <div className="web-layers-pane">
            <div className="web-layers-head">
              <button
                type="button"
                className="web-layers-toggle"
                aria-expanded={layersOpen}
                onClick={() => setLayersOpen((v) => !v)}
              >
                {layersOpen ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
                <span>Page Layers</span>
                <span className="web-count-badge">{activePage.sections.length}</span>
              </button>
              <button
                id="web-layers-add-btn"
                type="button"
                className="web-tiny-icon-btn"
                title="Add new section"
                aria-label="Add new section"
                onClick={() => onInsertComponent('preset-bento')}
              >
                <Plus size={14} />
              </button>
            </div>

            {layersOpen && (
              <div className="web-layers-list" id="web-page-layers-list">
                {activePage.sections.map((sec: WebSection, idx: number) => {
                  const isSel = sec.id === selectedSectionId;
                  return (
                    <div
                      key={sec.id}
                      id={`web-layer-${sec.id}`}
                      className={`web-layer-row ${isSel ? 'active' : ''} ${!sec.visible ? 'hidden-layer' : ''}`}
                      draggable
                      onDragStart={() => setDragIdx(idx)}
                      onDragOver={(e) => e.preventDefault()}
                      onDrop={() => {
                        if (dragIdx !== null && dragIdx !== idx) {
                          onReorderSections(dragIdx, idx);
                        }
                        setDragIdx(null);
                      }}
                      onClick={() => onSelectSection(sec.id)}
                    >
                      <span className="web-layer-drag" title="Drag to reorder">
                        <GripVertical size={12} />
                      </span>
                      <Layers size={12} className="web-layer-ic" />
                      <span className="web-layer-name">{sec.name}</span>

                      <div className="web-layer-actions" onClick={(e) => e.stopPropagation()}>
                        <button
                          type="button"
                          className="web-layer-act-btn"
                          title="Move up"
                          aria-label={`Move ${sec.name} up`}
                          disabled={idx === 0}
                          onClick={() => onReorderSections(idx, idx - 1)}
                        >
                          <ArrowUp size={11} />
                        </button>
                        <button
                          type="button"
                          className="web-layer-act-btn"
                          title="Move down"
                          aria-label={`Move ${sec.name} down`}
                          disabled={idx === activePage.sections.length - 1}
                          onClick={() => onReorderSections(idx, idx + 1)}
                        >
                          <ArrowDown size={11} />
                        </button>
                        <button
                          type="button"
                          className="web-layer-act-btn"
                          title={sec.visible ? 'Hide section' : 'Show section'}
                          aria-label={sec.visible ? `Hide ${sec.name}` : `Show ${sec.name}`}
                          onClick={() => onToggleSectionVisible(sec.id)}
                        >
                          {sec.visible ? <Eye size={12} /> : <EyeOff size={12} />}
                        </button>
                        <button
                          type="button"
                          className="web-layer-act-btn"
                          title={sec.locked ? 'Unlock section' : 'Lock section'}
                          aria-label={sec.locked ? `Unlock ${sec.name}` : `Lock ${sec.name}`}
                          onClick={() => onToggleSectionLock(sec.id)}
                        >
                          {sec.locked ? <Lock size={12} /> : <Unlock size={12} />}
                        </button>
                        <button
                          type="button"
                          className="web-layer-act-btn"
                          title="Duplicate section"
                          aria-label={`Duplicate ${sec.name}`}
                          onClick={() => onDuplicateSection(sec.id)}
                        >
                          <Copy size={11} />
                        </button>
                        <button
                          type="button"
                          className="web-layer-act-btn danger"
                          title="Delete section"
                          aria-label={`Delete ${sec.name}`}
                          onClick={() => onDeleteSection(sec.id)}
                        >
                          <Trash2 size={11} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ===================== COMPONENTS ===================== */}
      {activeTab === 'components' && (
        <div className="web-drawer-body">
          <div className="web-drawer-head">
            <h2>Components</h2>
            <button type="button" className="web-icon-btn" aria-label="Close drawer" onClick={onClose}>
              <X size={14} />
            </button>
          </div>
          <p className="web-drawer-hint">Click any pre-built section to insert it onto the active page.</p>
          <div className="web-comp-list">
            {WEB_COMPONENT_PRESETS.map((preset) => (
              <button
                key={preset.id}
                id={`web-comp-${preset.id}`}
                type="button"
                className="web-comp-card"
                onClick={() => onInsertComponent(preset.id)}
              >
                <div className="web-comp-top">
                  <span className="web-comp-name">{preset.name}</span>
                  <span className="web-comp-cat">{preset.category}</span>
                </div>
                <span className="web-comp-desc">{preset.description}</span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ===================== PAGES ===================== */}
      {activeTab === 'pages' && (
        <div className="web-drawer-body">
          <div className="web-drawer-head">
            <h2>Pages</h2>
            <button
              id="web-add-page-btn"
              type="button"
              className="web-mini-primary-btn"
              onClick={onAddPage}
            >
              <FilePlus2 size={13} />
              <span>New</span>
            </button>
            <button type="button" className="web-icon-btn" aria-label="Close drawer" onClick={onClose}>
              <X size={14} />
            </button>
          </div>

          <div className="web-pages-list">
            {pages.map((pg, idx) => {
              const isAct = pg.id === activePage.id;
              return (
                <div
                  key={pg.id}
                  className={`web-page-row ${isAct ? 'active' : ''}`}
                  onClick={() => onSelectPage(pg.id)}
                >
                  {editingPageId === pg.id ? (
                    <input
                      type="text"
                      className="web-page-rename"
                      value={pg.name}
                      autoFocus
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => onRenamePage(pg.id, e.target.value)}
                      onBlur={() => setEditingPageId(null)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' || e.key === 'Escape') setEditingPageId(null);
                      }}
                    />
                  ) : (
                    <div
                      className="web-page-meta"
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        setEditingPageId(pg.id);
                      }}
                    >
                      <span className="web-page-name">{pg.name}</span>
                      <span className="web-page-slug">{pg.slug}</span>
                    </div>
                  )}

                  <div className="web-layer-actions" onClick={(e) => e.stopPropagation()}>
                    <button
                      type="button"
                      className="web-layer-act-btn"
                      title="Move up"
                      disabled={idx === 0}
                      onClick={() => onReorderPages(idx, idx - 1)}
                    >
                      <ArrowUp size={11} />
                    </button>
                    <button
                      type="button"
                      className="web-layer-act-btn"
                      title="Duplicate page"
                      onClick={() => onDuplicatePage(pg.id)}
                    >
                      <Copy size={11} />
                    </button>
                    {pages.length > 1 && (
                      <button
                        type="button"
                        className="web-layer-act-btn danger"
                        title="Delete page"
                        onClick={() => onDeletePage(pg.id)}
                      >
                        <Trash2 size={11} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ===================== ASSETS (R2 STOCK PHOTOS + UPLOADS) ===================== */}
      {activeTab === 'assets' && (
        <div className="web-drawer-body">
          <div className="web-drawer-head">
            <h2>Assets</h2>
            <input
              ref={uploadInputRef}
              type="file"
              accept="image/*"
              hidden
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) {
                  handleUploadAsset(f);
                  e.target.value = '';
                }
              }}
            />
            <button
              type="button"
              className="web-mini-primary-btn"
              onClick={() => uploadInputRef.current?.click()}
            >
              <Upload size={12} />
              <span>Upload</span>
            </button>
            <button type="button" className="web-icon-btn" aria-label="Close drawer" onClick={onClose}>
              <X size={14} />
            </button>
          </div>

          <div className="web-search-box">
            <Search size={13} />
            <input
              type="search"
              placeholder="Search R2 stock photos..."
              value={assetQuery}
              onChange={(e) => setAssetQuery(e.target.value)}
            />
          </div>

          <div className="web-cat-pills">
            <button
              type="button"
              className={`web-cat-pill ${assetCat === 'All' ? 'active' : ''}`}
              onClick={() => setAssetCat('All')}
            >
              All
            </button>
            {PHOTO_LIBRARY_CATEGORIES.map((c) => (
              <button
                key={c}
                type="button"
                className={`web-cat-pill ${assetCat === c ? 'active' : ''}`}
                onClick={() => setAssetCat(c)}
              >
                {c.split(' ')[0]}
              </button>
            ))}
          </div>

          <div className="web-asset-grid">
            {uploadedAssets.map((u) => (
              <button
                key={u.id}
                type="button"
                className="web-asset-tile"
                title={`Apply ${u.title} to selected section`}
                onClick={() => onApplyAssetImage(u.url, u.title)}
              >
                <img src={u.url} alt={u.title} />
              </button>
            ))}
            {filteredPhotos.map((photo) => (
              <button
                key={photo.id}
                type="button"
                className="web-asset-tile"
                title={`Apply "${photo.title}" to selected section`}
                onClick={() => onApplyAssetImage(photo.fullUrl, photo.title)}
              >
                <img
                  src={photo.thumbUrl}
                  alt={photo.title}
                  loading="lazy"
                  crossOrigin="anonymous"
                />
              </button>
            ))}
          </div>
        </div>
      )}

      {/* ===================== CODE ===================== */}
      {activeTab === 'code' && (
        <div className="web-drawer-body">
          <div className="web-drawer-head">
            <h2>Custom CSS &amp; Code</h2>
            <button type="button" className="web-icon-btn" aria-label="Close drawer" onClick={onClose}>
              <X size={14} />
            </button>
          </div>
          <p className="web-drawer-hint">
            Inject custom CSS rules into your live canvas and exported HTML/ZIP bundle.
          </p>
          <textarea
            className="web-css-editor"
            rows={12}
            placeholder={`.gw-sec-hero h1 {\n  letter-spacing: -0.04em;\n}`}
            value={customCss}
            onChange={(e) => onChangeCustomCss(e.target.value)}
          />
          <button
            type="button"
            className="web-publish-btn"
            style={{ width: '100%', justifyContent: 'center', marginTop: 10 }}
            onClick={onOpenCodeView}
          >
            Open Full Code View
          </button>
        </div>
      )}

      {/* ===================== AI ASSISTANT ===================== */}
      {activeTab === 'ai' && (
        <div className="web-drawer-body">
          <div className="web-drawer-head">
            <h2>AI Builder</h2>
            <button type="button" className="web-icon-btn" aria-label="Close drawer" onClick={onClose}>
              <X size={14} />
            </button>
          </div>
          <p className="web-drawer-hint">
            Click a prompt below or type directly in the floating AI bar at the bottom of the canvas.
          </p>
          <div className="web-ai-presets">
            {AI_QUICK_PROMPTS.map((pr) => (
              <button
                key={pr}
                type="button"
                className="web-ai-preset-btn"
                onClick={() => onQuickAiPrompt(pr)}
              >
                <Sparkles size={13} />
                <span>{pr}</span>
              </button>
            ))}
          </div>

          {aiHistory.length > 0 && (
            <div className="web-ai-history">
              <div className="web-prop-head" style={{ marginTop: 14 }}>
                <span>Recent Generations</span>
              </div>
              {aiHistory.slice(0, 6).map((item, idx) => (
                <div key={`${item}-${idx}`} className="web-ai-hist-row">
                  {item}
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </aside>
  );
}
