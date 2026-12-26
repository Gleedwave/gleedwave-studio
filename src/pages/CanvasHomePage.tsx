import { useDeferredValue, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Link, Navigate, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { getActiveBrainContext } from '../utils/brainStore';
import type { StudioHandoffState } from '../utils/studioRouter';
import {
  ArrowRight,
  Crown,
  Sparkles,
  FolderOpen,
  LayoutTemplate,
  Presentation,
  Heart,
  Printer,
  Play,
  PenTool,
  Image as ImageIcon,
  Film,
  Table2,
  FileText,
  Maximize2,
  Upload,
  MoreHorizontal,
  Search,
  LayoutGrid,
  List,
  MoreHorizontal as DotsIcon,
  Copy,
  Pencil,
  Trash2,
  X,
  Loader2,
  Plus,
  ArrowUpDown,
} from 'lucide-react';
import {
  createProjectId,
  deleteProject,
  formatRelativeTime,
  listRecentProjects,
  loadProject,
  saveProject,
  subscribeRecentProjects,
  type StudioProjectSummary,
} from '../utils/projectStore';
import {
  CANVAS_SIZE_PRESETS,
  normalizeCanvasDocument,
  type CanvasDocument,
} from '../components/canvas/types';
import { createInitialCanvasDocument } from '../components/canvas/templates';
import {
  CORE_TEMPLATE_CATEGORIES,
  fetchTemplateDocument,
  fetchTemplatesIndex,
  instantiateTemplateDocument,
  resolveTemplateAssetUrl,
  type TemplateCatalogCategory,
  type TemplateCatalogEntry,
} from '../components/canvas/templateCatalog';
import { ingestImageFile, ingestVideoFile, isVideoFile } from '../components/canvas/canvasStorage';
import {
  createBlankCanvasDocument,
  createDocumentFromPrompt,
  createDocumentFromUploadedAsset,
} from '../components/canvas/promptStarter';
import { PageThumbnail } from '../components/canvas/LayerContent';
import { TemplateMediaThumb } from '../components/canvas/TemplateMediaThumb';
import '../components/canvas/canvasHome.css';

type HeroMode = 'designs' | 'templates' | 'ai';

interface CollectionDef {
  id: string;
  title: string;
  subtitle: string;
  bg: string;
  ink: string;
  filterCategory: 'All' | TemplateCatalogCategory;
  searchHint?: string;
  mediaType?: 'all' | 'static' | 'video';
}

const FEATURED_COLLECTIONS: CollectionDef[] = [
  {
    id: 'social-packs',
    title: 'Instagram Posts',
    subtitle: 'Square 1:1 & 4:5 feed posts',
    bg: 'linear-gradient(135deg, #e0f2fe 0%, #bae6fd 100%)',
    ink: '#0c4a6e',
    filterCategory: 'Instagram Post',
  },
  {
    id: 'yt-thumbnails',
    title: 'YouTube Thumbnails',
    subtitle: 'High-contrast 1280×720',
    bg: 'linear-gradient(135deg, #fee2e2 0%, #fecaca 100%)',
    ink: '#7f1d1d',
    filterCategory: 'YouTube Thumbnail',
  },
  {
    id: 'event-posters',
    title: 'Flyers & Posters',
    subtitle: 'Events, menus & print',
    bg: 'linear-gradient(135deg, #fef3c7 0%, #fde68a 100%)',
    ink: '#78350f',
    filterCategory: 'Flyer / Poster',
  },
  {
    id: 'investor-decks',
    title: 'Presentation Slides',
    subtitle: 'Clean 16:9 pitch decks',
    bg: 'linear-gradient(135deg, #e0e7ff 0%, #c7d2fe 100%)',
    ink: '#1e1b4b',
    filterCategory: 'Presentation Slide',
  },
  {
    id: 'minimal-quotes',
    title: 'Quote Cards',
    subtitle: 'Editorial quotes & statements',
    bg: 'linear-gradient(135deg, #d1fae5 0%, #a7f3d0 100%)',
    ink: '#064e3b',
    filterCategory: 'Quote Card',
  },
  {
    id: 'marketing-cards',
    title: 'Product Promos',
    subtitle: 'Launches, sales & offers',
    bg: 'linear-gradient(135deg, #fce7f3 0%, #fbcfe8 100%)',
    ink: '#831843',
    filterCategory: 'Product Promo',
  },
  {
    id: 'story-highlights',
    title: 'Stories & Reels',
    subtitle: 'Vertical 9:16 social stories',
    bg: 'linear-gradient(135deg, #dbeafe 0%, #bfdbfe 100%)',
    ink: '#1e3a8a',
    filterCategory: 'Instagram/TikTok Story',
  },
];

const PREFERRED_GALLERY_FORMATS = [
  '1:1',
  '4:5',
  '9:16',
  '16:9',
  '5:7',
  '3:4',
  '7:4',
  '2:5',
  '3:1',
  '4:1',
  'Letter',
] as const;
const GALLERY_PAGE_SIZE = 24;

const AI_SUGGESTIONS = [
  'Tech startup launch social post',
  'YouTube AI coding tutorial thumbnail',
  'Summer jazz festival poster',
  'Seed investor pitch deck cover',
];

function summarizeDoc(doc: CanvasDocument): string {
  const p = doc.pages[0];
  if (!p) return 'Design';
  return `${p.width}×${p.height} · ${doc.pages.length} ${doc.pages.length === 1 ? 'page' : 'pages'}`;
}

function classifyProjectType(doc?: CanvasDocument): string {
  const p = doc?.pages[0];
  if (!p) return 'custom';
  if (p.width === 1280 && p.height === 720) return 'thumbnail';
  if (p.width === 1920 && p.height === 1080) return 'deck';
  if (p.height > p.width * 1.25 && p.width >= 790) return 'poster';
  if (p.width === 1080) return 'social';
  return 'custom';
}

export default function CanvasHomePage() {
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const legacyProjectId = searchParams.get('project');
  const handoff = (location.state as StudioHandoffState | null) ?? null;

  const [heroMode, setHeroMode] = useState<HeroMode>('ai');
  const [promptText, setPromptText] = useState(() =>
    handoff?.studioStarter === 'social-post' ? 'Design a social post' : handoff?.studioPrompt ?? '',
  );
  const [catalog, setCatalog] = useState<TemplateCatalogEntry[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [galleryOpen, setGalleryOpen] = useState(true);
  const [galleryCategory, setGalleryCategory] = useState<string>(() =>
    handoff?.studioStarter === 'social-post' ? 'Social' : 'All',
  );
  const [galleryFormat, setGalleryFormat] = useState<string>('All');
  const [galleryMediaType, setGalleryMediaType] = useState<'all' | 'static' | 'video'>('all');
  const [gallerySearch, setGallerySearch] = useState('');
  const [galleryPage, setGalleryPage] = useState(1);
  const [activeCollectionId, setActiveCollectionId] = useState<string | null>(() =>
    handoff?.studioStarter === 'social-post' ? 'social-packs' : null,
  );
  const [launchingTemplateId, setLaunchingTemplateId] = useState<string | null>(null);

  // Recents state
  const [recents, setRecents] = useState<StudioProjectSummary[]>(() =>
    listRecentProjects().filter((p) => p.toolId === 'canvas'),
  );
  const [recentDocs, setRecentDocs] = useState<Record<string, CanvasDocument>>({});
  const [ownerFilter, setOwnerFilter] = useState<'all' | 'me'>('all');
  const [typeFilter, setTypeFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'updated' | 'name'>('updated');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');
  const [openMenuId, setOpenMenuId] = useState<string | null>(null);
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');

  // Custom Size & More Presets modals
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [morePresetsOpen, setMorePresetsOpen] = useState(false);
  const [customW, setCustomW] = useState(1080);
  const [customH, setCustomH] = useState(1080);

  const promptInputRef = useRef<HTMLInputElement>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const recentsSectionRef = useRef<HTMLElement>(null);
  const galleryRef = useRef<HTMLDivElement>(null);

  // Load templates catalog from R2 index.json
  useEffect(() => {
    let active = true;
    void fetchTemplatesIndex().then((entries) => {
      if (!active) return;
      setCatalog(entries);
      setCatalogLoading(false);
    });
    return () => {
      active = false;
    };
  }, []);

  // Subscribe to recent Canvas projects & hydrate thumbnails from IndexedDB
  useEffect(() => {
    const refresh = () => {
      setRecents(listRecentProjects().filter((p) => p.toolId === 'canvas'));
    };
    refresh();
    return subscribeRecentProjects(refresh);
  }, []);

  useEffect(() => {
    let active = true;
    void Promise.all(
      recents.map(async (proj) => {
        const rec = await loadProject<unknown>(proj.id);
        if (!rec?.data) return null;
        return [
          proj.id,
          normalizeCanvasDocument(rec.data, createInitialCanvasDocument()),
        ] as const;
      }),
    ).then((pairs) => {
      if (!active) return;
      const map: Record<string, CanvasDocument> = {};
      for (const pair of pairs) {
        if (pair) map[pair[0]] = pair[1];
      }
      setRecentDocs(map);
    });
    return () => {
      active = false;
    };
  }, [recents]);

  // Close card menus on outside click
  useEffect(() => {
    if (!openMenuId) return;
    const close = () => setOpenMenuId(null);
    window.addEventListener('pointerdown', close);
    return () => window.removeEventListener('pointerdown', close);
  }, [openMenuId]);

  const deferredGallerySearch = useDeferredValue(gallerySearch);

  const { galleryCategories, categoryCounts, galleryFormats } = useMemo(() => {
    const counts: Record<string, number> = { All: catalog.length };
    const formatSet = new Set<string>();
    for (const entry of catalog) {
      counts[entry.category] = (counts[entry.category] ?? 0) + 1;
      const ratio = entry.aspectRatio || entry.aspect_ratio;
      if (ratio) formatSet.add(ratio);
    }
    const corePresent = CORE_TEMPLATE_CATEGORIES.filter((c) => (counts[c] ?? 0) > 0);
    const extras = Object.keys(counts)
      .filter((c) => c !== 'All' && !(CORE_TEMPLATE_CATEGORIES as readonly string[]).includes(c))
      .sort();
    const cats = ['All', ...(corePresent.length > 0 ? corePresent : CORE_TEMPLATE_CATEGORIES), ...extras];
    const fmts = [
      'All',
      ...PREFERRED_GALLERY_FORMATS.filter((f) => formatSet.has(f)),
      ...[...formatSet].filter((f) => !(PREFERRED_GALLERY_FORMATS as readonly string[]).includes(f)).sort(),
    ];
    return { galleryCategories: cats, categoryCounts: counts, galleryFormats: fmts };
  }, [catalog]);

  const filteredTemplates = useMemo(() => {
    const q = deferredGallerySearch.trim().toLowerCase();
    return catalog.filter((entry) => {
      const catOk =
        galleryCategory === 'All' ||
        entry.category === galleryCategory ||
        entry.legacyCategory === galleryCategory;
      const ratio = entry.aspectRatio || entry.aspect_ratio;
      const fmtOk =
        galleryFormat === 'All' ||
        ratio.toLowerCase() === galleryFormat.toLowerCase();
      const typeOk = galleryMediaType === 'all' || entry.type === galleryMediaType;
      const qOk =
        !q ||
        entry.title.toLowerCase().includes(q) ||
        entry.category.toLowerCase().includes(q) ||
        entry.source.toLowerCase().includes(q) ||
        ratio.toLowerCase().includes(q) ||
        (entry.tags ?? []).some((t) => t.toLowerCase().includes(q));
      return catOk && fmtOk && typeOk && qOk;
    });
  }, [catalog, galleryCategory, galleryFormat, galleryMediaType, deferredGallerySearch]);

  const totalGalleryPages = Math.max(1, Math.ceil(filteredTemplates.length / GALLERY_PAGE_SIZE));
  const safeGalleryPage = Math.min(galleryPage, totalGalleryPages);
  const paginatedTemplates = useMemo(() => {
    const start = (safeGalleryPage - 1) * GALLERY_PAGE_SIZE;
    return filteredTemplates.slice(start, start + GALLERY_PAGE_SIZE);
  }, [filteredTemplates, safeGalleryPage]);

  const visibleRecents = useMemo(() => {
    const filtered = recents.filter((proj) => {
      if (ownerFilter === 'me' && !proj.id) return false;
      if (typeFilter !== 'all') {
        const kind = classifyProjectType(recentDocs[proj.id]);
        if (kind !== typeFilter) return false;
      }
      return true;
    });
    return [...filtered].sort((a, b) =>
      sortBy === 'name'
        ? a.name.localeCompare(b.name)
        : b.updatedAt - a.updatedAt,
    );
  }, [recents, recentDocs, ownerFilter, typeFilter, sortBy]);

  // Redirect legacy `/canvas?project=<id>` or `/design?project=<id>` links directly into `/design/edit/:projectId`
  if (legacyProjectId) {
    return (
      <Navigate
        to={`/design/edit/${encodeURIComponent(legacyProjectId)}`}
        replace
      />
    );
  }

  // ---- Project creation & handoff to Design Edit Page ----

  const launchNewProject = async (name: string, document: CanvasDocument) => {
    const projectId = createProjectId('canvas');
    await saveProject<CanvasDocument>({
      id: projectId,
      toolId: 'canvas',
      name: name.trim() || 'Untitled Design',
      updatedAt: Date.now(),
      schemaVersion: 2,
      summary: summarizeDoc(document),
      data: document,
    });
    navigate(`/design/edit/${encodeURIComponent(projectId)}`);
  };

  const handleLaunchPreset = async (label: string, width: number, height: number) => {
    const doc = createBlankCanvasDocument(width, height, label);
    await launchNewProject(label, doc);
  };

  const handleLaunchTemplate = async (entry: TemplateCatalogEntry) => {
    setLaunchingTemplateId(entry.id);
    try {
      const loaded = await fetchTemplateDocument(entry);
      if (!loaded) return;
      const instantiated = instantiateTemplateDocument(loaded, entry.id);
      await launchNewProject(entry.title, instantiated);
    } finally {
      setLaunchingTemplateId(null);
    }
  };

  const handlePromptSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmed = promptText.trim();
    if (heroMode === 'templates' && trimmed) {
      setGalleryOpen(true);
      setGallerySearch(trimmed);
      setGalleryPage(1);
      galleryRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    const { title, document } = createDocumentFromPrompt(
      trimmed || 'Modern creative design post',
      getActiveBrainContext() ?? undefined,
    );
    await launchNewProject(title, document);
  };

  const handleUploadLaunch = async (file: File) => {
    const asset = isVideoFile(file)
      ? await ingestVideoFile(file, 'upload')
      : await ingestImageFile(file, 'upload');
    const doc = createDocumentFromUploadedAsset(asset);
    const baseName = file.name.replace(/\.[^.]+$/, '') || 'Uploaded Design';
    await launchNewProject(baseName, doc);
  };

  const handleSelectMode = (mode: HeroMode) => {
    setHeroMode(mode);
    if (mode === 'designs') {
      recentsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    } else if (mode === 'templates') {
      setGalleryOpen(true);
      window.setTimeout(() => {
        galleryRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }, 40);
    } else {
      promptInputRef.current?.focus();
    }
  };

  const handleOpenCollection = (col: CollectionDef) => {
    setActiveCollectionId(col.id);
    setGalleryOpen(true);
    setGalleryCategory(col.filterCategory);
    setGalleryMediaType(col.mediaType ?? 'all');
    setGalleryFormat('All');
    setGallerySearch(col.searchHint ?? '');
    setGalleryPage(1);
    window.setTimeout(() => {
      galleryRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 40);
  };

  // ---- Recents Actions (Rename, Duplicate, Delete) ----

  const handleCommitRename = async (proj: StudioProjectSummary) => {
    const nextName = renameDraft.trim();
    setRenamingId(null);
    if (!nextName || nextName === proj.name) return;
    const full = await loadProject<CanvasDocument>(proj.id);
    if (!full) return;
    await saveProject<CanvasDocument>({
      ...full,
      name: nextName,
      updatedAt: Date.now(),
    });
  };

  const handleDuplicateRecent = async (proj: StudioProjectSummary) => {
    setOpenMenuId(null);
    const full = await loadProject<CanvasDocument>(proj.id);
    if (!full) return;
    const copyId = createProjectId('canvas');
    await saveProject<CanvasDocument>({
      ...full,
      id: copyId,
      name: `${proj.name} Copy`,
      updatedAt: Date.now(),
      data: structuredClone(full.data),
    });
  };

  const handleDeleteRecent = async (projId: string) => {
    setOpenMenuId(null);
    await deleteProject(projId);
  };

  const getCollectionMeta = (col: CollectionDef) => {
    const matches = catalog.filter((entry) => {
      const catOk = col.filterCategory === 'All' || entry.category === col.filterCategory;
      const typeOk = !col.mediaType || col.mediaType === 'all' || entry.type === col.mediaType;
      const hintOk =
        !col.searchHint ||
        entry.title.toLowerCase().includes(col.searchHint) ||
        (entry.tags ?? []).some((t) => t.toLowerCase().includes(col.searchHint!));
      return catOk && typeOk && hintOk;
    });
    // Pick visually distinct pair (preferring one OpenTempl + one Canvix when available)
    const canvixSample = matches.find((m) => m.source === 'Canvix');
    const otSample = matches.find((m) => m.source === 'OpenTempl');
    const samples =
      canvixSample && otSample
        ? [canvixSample, otSample]
        : matches.slice(0, 2);
    return { count: matches.length, samples };
  };

  return (
    <div className="cnvh-scroll-wrap">
      <div className="cnvh-page">
        {/* 1. Soft Pastel Gradient Hero Banner */}
        <section className="cnvh-hero" aria-label="Design home hero">
          <div className="cnvh-hero-top">
            <span className="cnvh-hero-kicker">
              <Sparkles size={14} color="#2563eb" />
              Gleedwave Design
            </span>
            <Link
              id="canvas-home-upgrade-btn"
              to="/pricing"
              className="cnvh-upgrade-pill"
            >
              <Crown size={13} color="#d97706" />
              <span>Upgrade plan</span>
            </Link>
          </div>

          <h1 className="cnvh-hero-title">What will you design today?</h1>

          <div className="cnvh-mode-pills" role="tablist" aria-label="Design mode">
            <button
              id="canvas-home-mode-designs"
              type="button"
              role="tab"
              aria-selected={heroMode === 'designs'}
              className={`cnvh-mode-pill ${heroMode === 'designs' ? 'active' : ''}`}
              onClick={() => handleSelectMode('designs')}
            >
              <FolderOpen size={14} />
              <span>Your designs</span>
            </button>
            <button
              id="canvas-home-mode-templates"
              type="button"
              role="tab"
              aria-selected={heroMode === 'templates'}
              className={`cnvh-mode-pill ${heroMode === 'templates' ? 'active' : ''}`}
              onClick={() => handleSelectMode('templates')}
            >
              <LayoutTemplate size={14} />
              <span>Templates</span>
            </button>
            <button
              id="canvas-home-mode-ai"
              type="button"
              role="tab"
              aria-selected={heroMode === 'ai'}
              className={`cnvh-mode-pill ${heroMode === 'ai' ? 'active' : ''}`}
              onClick={() => handleSelectMode('ai')}
            >
              <Sparkles size={14} />
              <span>Gleedwave AI</span>
            </button>
          </div>

          <form
            className={`cnvh-prompt-form ${heroMode === 'ai' ? 'ai-highlighted' : ''}`}
            onSubmit={(e) => {
              void handlePromptSubmit(e);
            }}
          >
            <Sparkles size={17} className="cnvh-prompt-icon" />
            <input
              ref={promptInputRef}
              id="canvas-home-prompt-input"
              type="text"
              className="cnvh-prompt-input"
              placeholder={
                heroMode === 'templates'
                  ? 'Search templates by style, format, or topic...'
                  : "Describe your idea, and I'll bring it to life"
              }
              value={promptText}
              onChange={(e) => {
                setPromptText(e.target.value);
                if (heroMode === 'templates') {
                  setGalleryOpen(true);
                  setGallerySearch(e.target.value);
                  setGalleryPage(1);
                }
              }}
            />
            <button
              id="canvas-home-prompt-submit"
              type="submit"
              className="cnvh-prompt-submit"
              title="Create design"
              aria-label="Bring idea to life"
            >
              <ArrowRight size={17} />
            </button>
          </form>

          {heroMode === 'ai' && (
            <div className="cnvh-ai-chips">
              {AI_SUGGESTIONS.map((idea) => (
                <button
                  key={idea}
                  type="button"
                  className="cnvh-ai-chip"
                  onClick={() => {
                    const { title, document } = createDocumentFromPrompt(idea);
                    void launchNewProject(title, document);
                  }}
                >
                  {idea}
                </button>
              ))}
            </div>
          )}
        </section>

        {/* 2. Horizontal Quick-Create Icon Row */}
        <section className="cnvh-quick-section" aria-label="Quick create">
          <input
            ref={uploadInputRef}
            id="canvas-home-upload-input"
            type="file"
            accept="image/*,video/*,.svg"
            style={{ display: 'none' }}
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) {
                void handleUploadLaunch(file);
                e.target.value = '';
              }
            }}
          />

          <div className="cnvh-quick-row">
            <button
              id="canvas-quick-presentation"
              type="button"
              className="cnvh-quick-tile"
              onClick={() => void handleLaunchPreset('Presentation (16:9)', 1920, 1080)}
            >
              <span className="cnvh-quick-circle" style={{ background: '#f97316' }}>
                <Presentation size={20} />
              </span>
              <span className="cnvh-quick-label">Presentation</span>
            </button>

            <button
              id="canvas-quick-social"
              type="button"
              className="cnvh-quick-tile"
              onClick={() => void handleLaunchPreset('Instagram Post', 1080, 1080)}
            >
              <span className="cnvh-quick-circle" style={{ background: '#ec4899' }}>
                <Heart size={20} />
              </span>
              <span className="cnvh-quick-label">Social media</span>
            </button>

            <button
              id="canvas-quick-printables"
              type="button"
              className="cnvh-quick-tile"
              onClick={() => void handleLaunchPreset('A4 Poster', 1240, 1754)}
            >
              <span className="cnvh-quick-circle" style={{ background: '#10b981' }}>
                <Printer size={20} />
              </span>
              <span className="cnvh-quick-label">Printables</span>
            </button>

            <button
              id="canvas-quick-thumbnail"
              type="button"
              className="cnvh-quick-tile"
              onClick={() => void handleLaunchPreset('YouTube Thumbnail', 1280, 720)}
            >
              <span className="cnvh-quick-circle" style={{ background: '#ef4444' }}>
                <Play size={20} />
              </span>
              <span className="cnvh-quick-label">Thumbnail</span>
            </button>

            <Link
              id="canvas-quick-whiteboard"
              to="/board"
              className="cnvh-quick-tile"
            >
              <span className="cnvh-quick-circle" style={{ background: '#0d9488' }}>
                <PenTool size={20} />
              </span>
              <span className="cnvh-quick-label">Whiteboard</span>
            </Link>

            <Link
              id="canvas-quick-photo"
              to="/photo"
              className="cnvh-quick-tile"
            >
              <span className="cnvh-quick-circle" style={{ background: '#0284c7' }}>
                <ImageIcon size={20} />
              </span>
              <span className="cnvh-quick-label">Photo editor</span>
            </Link>

            <Link
              id="canvas-quick-video"
              to="/cut"
              className="cnvh-quick-tile"
            >
              <span className="cnvh-quick-circle" style={{ background: '#4f46e5' }}>
                <Film size={20} />
              </span>
              <span className="cnvh-quick-label">Video</span>
            </Link>

            <a
              id="canvas-quick-sheet"
              href="https://drive.gleedwave.ai"
              target="_blank"
              rel="noopener noreferrer"
              className="cnvh-quick-tile"
            >
              <span className="cnvh-quick-circle" style={{ background: '#16a34a' }}>
                <Table2 size={20} />
              </span>
              <span className="cnvh-quick-label">Sheet</span>
            </a>

            <a
              id="canvas-quick-doc"
              href="https://drive.gleedwave.ai"
              target="_blank"
              rel="noopener noreferrer"
              className="cnvh-quick-tile"
            >
              <span className="cnvh-quick-circle" style={{ background: '#2563eb' }}>
                <FileText size={20} />
              </span>
              <span className="cnvh-quick-label">Doc</span>
            </a>

            <button
              id="canvas-quick-custom"
              type="button"
              className="cnvh-quick-tile"
              onClick={() => setCustomModalOpen(true)}
            >
              <span className="cnvh-quick-circle" style={{ background: '#334155' }}>
                <Maximize2 size={19} />
              </span>
              <span className="cnvh-quick-label">Custom size</span>
            </button>

            <button
              id="canvas-quick-upload"
              type="button"
              className="cnvh-quick-tile"
              onClick={() => uploadInputRef.current?.click()}
            >
              <span className="cnvh-quick-circle" style={{ background: '#0891b2' }}>
                <Upload size={19} />
              </span>
              <span className="cnvh-quick-label">Upload</span>
            </button>

            <button
              id="canvas-quick-more"
              type="button"
              className="cnvh-quick-tile"
              onClick={() => setMorePresetsOpen(true)}
            >
              <span className="cnvh-quick-circle" style={{ background: '#64748b' }}>
                <MoreHorizontal size={20} />
              </span>
              <span className="cnvh-quick-label">More</span>
            </button>
          </div>
        </section>

        {/* 3. "See what's new" Featured Template Collections + Searchable Gallery */}
        <section className="cnvh-section" aria-label="Featured template collections">
          <div className="cnvh-section-head">
            <h2 className="cnvh-section-title">See what&apos;s new</h2>
            <button
              id="canvas-home-browse-all-btn"
              type="button"
              className="cnvh-link-btn"
              onClick={() => {
                setActiveCollectionId(null);
                setGalleryCategory('All');
                setGalleryFormat('All');
                setGalleryMediaType('all');
                setGallerySearch('');
                setGalleryPage(1);
                setGalleryOpen((v) => !v);
              }}
            >
              <span>
                {galleryOpen
                  ? 'Hide template gallery'
                  : catalog.length > 0
                    ? `Browse all ${catalog.length} templates`
                    : 'Browse all templates'}
              </span>
              <ArrowRight size={13} />
            </button>
          </div>

          <div className="cnvh-collections-track">
            {FEATURED_COLLECTIONS.map((col) => {
              const { count, samples } = getCollectionMeta(col);
              const isSelected = activeCollectionId === col.id && galleryOpen;
              return (
                <button
                  key={col.id}
                  id={`canvas-collection-${col.id}`}
                  type="button"
                  className={`cnvh-collection-card ${isSelected ? 'active' : ''}`}
                  style={{ background: col.bg, color: col.ink }}
                  onClick={() => handleOpenCollection(col)}
                >
                  <div className="cnvh-collection-head">
                    <span className="cnvh-collection-title">{col.title}</span>
                    <span className="cnvh-collection-sub">{col.subtitle}</span>
                  </div>

                  {count > 0 && (
                    <span className="cnvh-collection-count">{count} templates</span>
                  )}

                  <div className="cnvh-collection-fan" aria-hidden="true">
                    {samples.map((s, idx) => {
                      const thumbSrc = resolveTemplateAssetUrl(s.thumb_url);
                      return (
                        <div
                          key={s.id}
                          className={`cnvh-fan-card f${idx}${thumbSrc ? ' has-img' : ''}`}
                          style={
                            thumbSrc
                              ? undefined
                              : {
                                  background: s.bgEnd
                                    ? `linear-gradient(135deg, ${s.bg ?? '#fff'}, ${s.bgEnd})`
                                    : (s.bg ?? '#ffffff'),
                                  color: s.ink ?? '#0f172a',
                                }
                          }
                        >
                          {thumbSrc ? (
                            <img
                              src={thumbSrc}
                              alt=""
                              className="cnvh-fan-img"
                              loading="lazy"
                              decoding="async"
                              crossOrigin={/^https?:\/\//i.test(thumbSrc) ? 'anonymous' : undefined}
                            />
                          ) : (
                            <>
                              <span
                                className="cnvh-fan-bar"
                                style={{ background: s.accent ?? '#2563eb' }}
                              />
                              <span className="cnvh-fan-txt">{s.headline || s.title}</span>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </button>
              );
            })}
          </div>

          {/* Searchable, Paginated R2 Template Gallery */}
          {galleryOpen && (
            <div ref={galleryRef} id="canvas-home-template-gallery" className="cnvh-gallery-panel">
              <div className="cnvh-gallery-toolbar">
                <div className="cnvh-gallery-chips">
                  {galleryCategories.map((cat) => {
                    const slug = cat.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
                    return (
                      <button
                        key={cat}
                        id={`canvas-home-cat-${slug}`}
                        type="button"
                        className={`cnvh-cat-chip ${galleryCategory === cat ? 'active' : ''}`}
                        onClick={() => {
                          setGalleryCategory(cat);
                          setGalleryPage(1);
                          setActiveCollectionId(null);
                        }}
                      >
                        <span>{cat}</span>
                        {(categoryCounts[cat] ?? 0) > 0 && (
                          <span className="cnvh-cat-chip-count">
                            {categoryCounts[cat]}
                          </span>
                        )}
                      </button>
                    );
                  })}
                </div>

                <div className="cnvh-gallery-controls-right">
                  <select
                    id="canvas-home-format-filter"
                    aria-label="Filter by format aspect ratio"
                    className="cnvh-filter-select"
                    value={galleryFormat}
                    onChange={(e) => {
                      setGalleryFormat(e.target.value);
                      setGalleryPage(1);
                    }}
                  >
                    {galleryFormats.map((fmt) => (
                      <option key={fmt} value={fmt}>
                        {fmt === 'All' ? 'Format: All' : `Format: ${fmt}`}
                      </option>
                    ))}
                  </select>

                  <select
                    id="canvas-home-type-filter"
                    aria-label="Filter by static or video templates"
                    className="cnvh-filter-select"
                    value={galleryMediaType}
                    onChange={(e) => {
                      setGalleryMediaType(e.target.value as 'all' | 'static' | 'video');
                      setGalleryPage(1);
                    }}
                  >
                    <option value="all">Type: All</option>
                    <option value="static">Static</option>
                    <option value="video">Short Video</option>
                  </select>

                  <div className="cnvh-gallery-search">
                    <Search size={13} />
                    <input
                      id="canvas-home-gallery-search"
                      type="text"
                      placeholder="Filter templates..."
                      value={gallerySearch}
                      onChange={(e) => {
                        setGallerySearch(e.target.value);
                        setGalleryPage(1);
                      }}
                    />
                  </div>
                </div>
              </div>

              {catalogLoading ? (
                <div className="cnvh-empty-recents">
                  <Loader2 size={18} className="spin" />
                  <span>Loading R2 templates…</span>
                </div>
              ) : filteredTemplates.length === 0 ? (
                <div className="cnvh-empty-recents">
                  <span>No templates match the current filters.</span>
                </div>
              ) : (
                <>
                  <div className="cnvh-gallery-grid">
                    {paginatedTemplates.map((entry) => {
                      const isBusy = launchingTemplateId === entry.id;
                      return (
                        <button
                          key={entry.id}
                          id={`canvas-home-tpl-${entry.id}`}
                          type="button"
                          className="cnvh-tpl-card"
                          onClick={() => void handleLaunchTemplate(entry)}
                        >
                          <div className="cnvh-tpl-preview">
                            <TemplateMediaThumb entry={entry} />
                            <span className="cnvh-tpl-source">{entry.aspect_ratio}</span>
                            {entry.pageCount && entry.pageCount > 1 && (
                              <span className="cnvh-tpl-pages mono">{entry.pageCount}p</span>
                            )}
                            {isBusy && (
                              <span className="cnvh-tpl-loading-overlay">
                                <Loader2 size={18} className="spin" />
                              </span>
                            )}
                          </div>

                          <div className="cnvh-tpl-meta">
                            <span className="cnvh-tpl-name">{entry.title}</span>
                            <span className="cnvh-tpl-sub">
                              <span>
                                {entry.category}
                                {entry.type === 'video' ? ' · Video' : ''}
                              </span>
                              <span className="mono">
                                {entry.width}×{entry.height}
                              </span>
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>

                  {totalGalleryPages > 1 && (
                    <div className="cnvh-pagination-bar" id="canvas-home-pagination">
                      <span className="cnvh-pagination-info">
                        Showing {(safeGalleryPage - 1) * GALLERY_PAGE_SIZE + 1}–
                        {Math.min(safeGalleryPage * GALLERY_PAGE_SIZE, filteredTemplates.length)} of{' '}
                        {filteredTemplates.length} templates
                      </span>
                      <div className="cnvh-pagination-btns">
                        <button
                          type="button"
                          className="cnvh-cat-chip"
                          disabled={safeGalleryPage <= 1}
                          onClick={() => setGalleryPage((p) => Math.max(1, p - 1))}
                        >
                          Previous
                        </button>
                        <span className="mono" style={{ fontSize: '0.76rem', padding: '0 6px' }}>
                          Page {safeGalleryPage} / {totalGalleryPages}
                        </span>
                        <button
                          type="button"
                          className="cnvh-cat-chip"
                          disabled={safeGalleryPage >= totalGalleryPages}
                          onClick={() => setGalleryPage((p) => Math.min(totalGalleryPages, p + 1))}
                        >
                          Next
                        </button>
                      </div>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </section>

        {/* 4. "Recents" Grid / List Section */}
        <section
          ref={recentsSectionRef}
          id="canvas-home-recents"
          className="cnvh-section"
          aria-label="Recent designs"
        >
          <div className="cnvh-section-head">
            <h2 className="cnvh-section-title">Recents</h2>

            <div className="cnvh-recents-controls">
              <select
                aria-label="Filter by owner"
                className="cnvh-filter-select"
                value={ownerFilter}
                onChange={(e) => setOwnerFilter(e.target.value as 'all' | 'me')}
              >
                <option value="all">Owner: Anyone</option>
                <option value="me">Owner: Me (Local)</option>
              </select>

              <select
                aria-label="Filter by design type"
                className="cnvh-filter-select"
                value={typeFilter}
                onChange={(e) => setTypeFilter(e.target.value)}
              >
                <option value="all">Type: All</option>
                <option value="social">Social</option>
                <option value="thumbnail">Thumbnails</option>
                <option value="poster">Posters & Print</option>
                <option value="deck">Decks</option>
                <option value="custom">Custom</option>
              </select>

              <button
                type="button"
                className="cnvh-filter-select"
                style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
                onClick={() =>
                  setSortBy((prev) => (prev === 'updated' ? 'name' : 'updated'))
                }
                title="Toggle sort order"
              >
                <ArrowUpDown size={12} />
                <span>{sortBy === 'updated' ? 'Last edited' : 'Name A–Z'}</span>
              </button>

              <div className="cnvh-view-toggle" role="group" aria-label="View layout">
                <button
                  type="button"
                  className={viewMode === 'grid' ? 'active' : ''}
                  onClick={() => setViewMode('grid')}
                  title="Grid view"
                  aria-label="Grid view"
                >
                  <LayoutGrid size={14} />
                </button>
                <button
                  type="button"
                  className={viewMode === 'list' ? 'active' : ''}
                  onClick={() => setViewMode('list')}
                  title="List view"
                  aria-label="List view"
                >
                  <List size={14} />
                </button>
              </div>
            </div>
          </div>

          {visibleRecents.length === 0 ? (
            <div className="cnvh-empty-recents">
              <strong>No recent designs yet</strong>
              <span>
                Pick any template above, type an idea into Gleedwave AI, or start with a blank design.
              </span>
              <button
                id="canvas-home-new-blank-btn"
                type="button"
                className="btn btn-sm btn-accent"
                onClick={() => void handleLaunchPreset('Untitled Design', 1080, 1080)}
              >
                <Plus size={14} /> Create blank 1080×1080 design
              </button>
            </div>
          ) : viewMode === 'grid' ? (
            <div className="cnvh-recents-grid">
              {visibleRecents.map((proj) => {
                const doc = recentDocs[proj.id];
                const firstPage = doc?.pages[0];
                const isRenaming = renamingId === proj.id;
                return (
                  <div
                    key={proj.id}
                    id={`canvas-recent-${proj.id}`}
                    className={`cnvh-recent-card ${openMenuId === proj.id ? 'menu-open' : ''}`}
                    onClick={() => {
                      if (!isRenaming) {
                        navigate(`/design/edit/${encodeURIComponent(proj.id)}`);
                      }
                    }}
                  >
                    <div className="cnvh-recent-thumb">
                      {firstPage ? (
                        <PageThumbnail page={firstPage} maxWidth={184} maxHeight={132} />
                      ) : (
                        <LayoutTemplate size={24} color="#94a3b8" />
                      )}
                    </div>

                    <div className="cnvh-recent-foot">
                      <div className="cnvh-recent-info">
                        {isRenaming ? (
                          <input
                            className="cnvh-recent-rename-input"
                            autoFocus
                            value={renameDraft}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => setRenameDraft(e.target.value)}
                            onBlur={() => void handleCommitRename(proj)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter') void handleCommitRename(proj);
                              if (e.key === 'Escape') setRenamingId(null);
                            }}
                          />
                        ) : (
                          <span className="cnvh-recent-title">{proj.name}</span>
                        )}
                        <span className="cnvh-recent-meta">
                          {proj.summary ? `${proj.summary} · ` : ''}
                          {formatRelativeTime(proj.updatedAt)}
                        </span>
                      </div>

                      <div
                        className="cnvh-menu-anchor"
                        onPointerDown={(e) => e.stopPropagation()}
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          className="cnvh-dots-btn"
                          aria-label={`Actions for ${proj.name}`}
                          onClick={() =>
                            setOpenMenuId((cur) => (cur === proj.id ? null : proj.id))
                          }
                        >
                          <DotsIcon size={15} />
                        </button>

                        {openMenuId === proj.id && (
                          <div className="cnvh-card-menu">
                            <button
                              type="button"
                              onClick={() => {
                                setOpenMenuId(null);
                                setRenamingId(proj.id);
                                setRenameDraft(proj.name);
                              }}
                            >
                              <Pencil size={13} /> Rename
                            </button>
                            <button
                              type="button"
                              onClick={() => void handleDuplicateRecent(proj)}
                            >
                              <Copy size={13} /> Duplicate
                            </button>
                            <button
                              type="button"
                              className="danger"
                              onClick={() => void handleDeleteRecent(proj.id)}
                            >
                              <Trash2 size={13} /> Delete
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="cnvh-recents-list">
              {visibleRecents.map((proj) => {
                const firstPage = recentDocs[proj.id]?.pages[0];
                return (
                  <div
                    key={proj.id}
                    className={`cnvh-recent-list-row ${openMenuId === proj.id ? 'menu-open' : ''}`}
                    onClick={() =>
                      navigate(`/design/edit/${encodeURIComponent(proj.id)}`)
                    }
                  >
                    <div className="cnvh-recent-list-thumb">
                      {firstPage ? (
                        <PageThumbnail page={firstPage} maxWidth={58} maxHeight={40} />
                      ) : (
                        <LayoutTemplate size={16} color="#94a3b8" />
                      )}
                    </div>
                    <div className="cnvh-recent-info">
                      <span className="cnvh-recent-title">{proj.name}</span>
                      <span className="cnvh-recent-meta">
                        {proj.summary || 'Design'} · Edited{' '}
                        {formatRelativeTime(proj.updatedAt)}
                      </span>
                    </div>
                    <div
                      className="cnvh-menu-anchor"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        className="cnvh-dots-btn"
                        aria-label={`Actions for ${proj.name}`}
                        onClick={() =>
                          setOpenMenuId((cur) => (cur === proj.id ? null : proj.id))
                        }
                      >
                        <DotsIcon size={15} />
                      </button>
                      {openMenuId === proj.id && (
                        <div className="cnvh-card-menu">
                          <button
                            type="button"
                            onClick={() => void handleDuplicateRecent(proj)}
                          >
                            <Copy size={13} /> Duplicate
                          </button>
                          <button
                            type="button"
                            className="danger"
                            onClick={() => void handleDeleteRecent(proj.id)}
                          >
                            <Trash2 size={13} /> Delete
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Custom Size Modal */}
      {customModalOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="canvas-home-custom-title"
          onClick={() => setCustomModalOpen(false)}
        >
          <div className="cnvh-modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="cnvh-modal-head">
              <h2 id="canvas-home-custom-title">Custom Size</h2>
              <button
                type="button"
                className="cnv-icon-btn"
                onClick={() => setCustomModalOpen(false)}
                aria-label="Close custom size dialog"
              >
                <X size={16} />
              </button>
            </div>
            <form
              className="cnvh-modal-body"
              onSubmit={(e) => {
                e.preventDefault();
                setCustomModalOpen(false);
                void handleLaunchPreset(
                  `Custom ${customW}×${customH}`,
                  customW,
                  customH,
                );
              }}
            >
              <div className="cnv-size-custom-row">
                <label>
                  <span>Width (px)</span>
                  <input
                    id="canvas-home-custom-w"
                    type="number"
                    min={120}
                    max={4096}
                    className="mono"
                    value={customW}
                    onChange={(e) => setCustomW(Number(e.target.value))}
                  />
                </label>
                <span className="cnv-size-times">×</span>
                <label>
                  <span>Height (px)</span>
                  <input
                    id="canvas-home-custom-h"
                    type="number"
                    min={120}
                    max={4096}
                    className="mono"
                    value={customH}
                    onChange={(e) => setCustomH(Number(e.target.value))}
                  />
                </label>
              </div>
              <button
                id="canvas-home-custom-create-btn"
                type="submit"
                className="btn btn-accent"
              >
                Create new design
              </button>
            </form>
          </div>
        </div>
      )}

      {/* More Dimension Presets Modal */}
      {morePresetsOpen && (
        <div
          className="modal-backdrop"
          role="dialog"
          aria-modal="true"
          aria-labelledby="canvas-home-more-title"
          onClick={() => setMorePresetsOpen(false)}
        >
          <div className="cnvh-modal-card wide" onClick={(e) => e.stopPropagation()}>
            <div className="cnvh-modal-head">
              <h2 id="canvas-home-more-title">All Design Dimension Presets</h2>
              <button
                type="button"
                className="cnv-icon-btn"
                onClick={() => setMorePresetsOpen(false)}
                aria-label="Close presets dialog"
              >
                <X size={16} />
              </button>
            </div>
            <div className="cnvh-modal-body">
              <div className="cnvh-presets-grid">
                {CANVAS_SIZE_PRESETS.map((preset) => (
                  <button
                    key={preset.id}
                    type="button"
                    className="cnvh-preset-tile"
                    onClick={() => {
                      setMorePresetsOpen(false);
                      void handleLaunchPreset(
                        preset.label,
                        preset.width,
                        preset.height,
                      );
                    }}
                  >
                    <strong>{preset.label}</strong>
                    <span className="mono">
                      {preset.category} · {preset.width}×{preset.height}px
                    </span>
                  </button>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
