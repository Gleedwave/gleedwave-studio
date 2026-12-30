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
  Minimize2,
  Cpu,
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
  Home,
  Shapes,
  Palette,
  Type,
  Wrench,
  Star,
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
  inferCategoryFromLabelOrSize,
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
import { canAccessTier } from '../utils/entitlements';
import { ProUpgradeModal } from '../components/canvas/ProUpgradeModal';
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
    id: 'starter-logos',
    title: 'Logos',
    subtitle: '20 original badges, monograms & marks',
    bg: 'linear-gradient(135deg, #ede9fe 0%, #ddd6fe 100%)',
    ink: '#3b0764',
    filterCategory: 'Logos',
  },
  {
    id: 'starter-flyers-signs',
    title: 'Flyers & Signs',
    subtitle: '20 store signs, menus, events & promos',
    bg: 'linear-gradient(135deg, #fef3c7 0%, #fde68a 100%)',
    ink: '#78350f',
    filterCategory: 'Flyers & Signs',
  },
  {
    id: 'starter-collages',
    title: 'Collages',
    subtitle: '20 photo grids, polaroids & vision boards',
    bg: 'linear-gradient(135deg, #fce7f3 0%, #fbcfe8 100%)',
    ink: '#831843',
    filterCategory: 'Collages',
  },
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

type DesignRailId =
  | 'home'
  | 'templates'
  | 'elements'
  | 'brand'
  | 'uploads'
  | 'text'
  | 'tools'
  | 'projects';

const DESIGN_RAIL_ITEMS: { id: DesignRailId; label: string; icon: typeof Home }[] = [
  { id: 'home', label: 'Home', icon: Home },
  { id: 'templates', label: 'Templates', icon: LayoutTemplate },
  { id: 'elements', label: 'Elements', icon: Shapes },
  { id: 'brand', label: 'Brand', icon: Palette },
  { id: 'uploads', label: 'Uploads', icon: Upload },
  { id: 'text', label: 'Text', icon: Type },
  { id: 'tools', label: 'Tools', icon: Wrench },
  { id: 'projects', label: 'Projects', icon: FolderOpen },
];

interface ArcCategoryDef {
  id: string;
  domId: string;
  label: string;
  tooltip: string;
  color: string;
  icon: typeof Presentation;
  xPct: number;
  yPx: number;
  driftX: number;
  bobY: number;
  durSec: number;
  delaySec: number;
  kind: 'preset' | 'route' | 'external' | 'custom' | 'upload' | 'more';
  preset?: { label: string; width: number; height: number };
  to?: string;
  href?: string;
}

const ARC_CATEGORIES: ArcCategoryDef[] = [
  {
    id: 'presentation',
    domId: 'canvas-quick-presentation',
    label: 'Presentation',
    tooltip: '16:9 widescreen pitch deck (1920×1080)',
    color: '#f97316',
    icon: Presentation,
    xPct: 5.5,
    yPx: 176,
    driftX: 4,
    bobY: -6,
    durSec: 6.4,
    delaySec: 0,
    kind: 'preset',
    preset: { label: 'Presentation (16:9)', width: 1920, height: 1080 },
  },
  {
    id: 'social',
    domId: 'canvas-quick-social',
    label: 'Social media',
    tooltip: 'Square Instagram & social post (1080×1080)',
    color: '#ec4899',
    icon: Heart,
    xPct: 12.2,
    yPx: 118,
    driftX: 5,
    bobY: -7,
    durSec: 6.9,
    delaySec: -0.9,
    kind: 'preset',
    preset: { label: 'Instagram Post', width: 1080, height: 1080 },
  },
  {
    id: 'printables',
    domId: 'canvas-quick-printables',
    label: 'Printables',
    tooltip: 'Print-ready A4 poster & flyer (1240×1754)',
    color: '#10b981',
    icon: Printer,
    xPct: 20.0,
    yPx: 72,
    driftX: 5,
    bobY: -6,
    durSec: 7.2,
    delaySec: -1.8,
    kind: 'preset',
    preset: { label: 'A4 Poster', width: 1240, height: 1754 },
  },
  {
    id: 'thumbnail',
    domId: 'canvas-quick-thumbnail',
    label: 'Thumbnail',
    tooltip: 'High-contrast YouTube thumbnail (1280×720)',
    color: '#ef4444',
    icon: Play,
    xPct: 28.6,
    yPx: 38,
    driftX: 4,
    bobY: -8,
    durSec: 6.6,
    delaySec: -2.4,
    kind: 'preset',
    preset: { label: 'YouTube Thumbnail', width: 1280, height: 720 },
  },
  {
    id: 'whiteboard',
    domId: 'canvas-quick-whiteboard',
    label: 'Whiteboard',
    tooltip: 'Infinite collaborative diagramming canvas',
    color: '#14b8a6',
    icon: PenTool,
    xPct: 37.8,
    yPx: 18,
    driftX: 4,
    bobY: -7,
    durSec: 7.0,
    delaySec: -3.1,
    kind: 'route',
    to: '/board',
  },
  {
    id: 'photo',
    domId: 'canvas-quick-photo',
    label: 'Photo editor',
    tooltip: 'Layered WebGL photo retouching & color grading',
    color: '#2563eb',
    icon: ImageIcon,
    xPct: 47.4,
    yPx: 8,
    driftX: 3,
    bobY: -8,
    durSec: 6.2,
    delaySec: -0.5,
    kind: 'route',
    to: '/photo',
  },
  {
    id: 'video',
    domId: 'canvas-quick-video',
    label: 'Video',
    tooltip: 'Multi-track timeline & video editor',
    color: '#8b5cf6',
    icon: Film,
    xPct: 57.0,
    yPx: 14,
    driftX: -3,
    bobY: -7,
    durSec: 6.8,
    delaySec: -1.4,
    kind: 'route',
    to: '/cut',
  },
  {
    id: 'sheet',
    domId: 'canvas-quick-sheet',
    label: 'Sheet',
    tooltip: 'Open Gleedwave Sheets in Drive',
    color: '#16a34a',
    icon: Table2,
    xPct: 66.2,
    yPx: 32,
    driftX: -4,
    bobY: -6,
    durSec: 7.3,
    delaySec: -2.1,
    kind: 'external',
    href: 'https://drive.gleedwave.ai',
  },
  {
    id: 'doc',
    domId: 'canvas-quick-doc',
    label: 'Doc',
    tooltip: 'Open Gleedwave Docs in Drive',
    color: '#3b82f6',
    icon: FileText,
    xPct: 74.8,
    yPx: 62,
    driftX: -5,
    bobY: -7,
    durSec: 6.7,
    delaySec: -2.9,
    kind: 'external',
    href: 'https://drive.gleedwave.ai',
  },
  {
    id: 'custom',
    domId: 'canvas-quick-custom',
    label: 'Custom size',
    tooltip: 'Start with exact pixel dimensions',
    color: '#6366f1',
    icon: Maximize2,
    xPct: 82.6,
    yPx: 104,
    driftX: -5,
    bobY: -6,
    durSec: 7.1,
    delaySec: -3.7,
    kind: 'custom',
  },
  {
    id: 'upload',
    domId: 'canvas-quick-upload',
    label: 'Upload',
    tooltip: 'Import an image, SVG, or video onto a new canvas',
    color: '#06b6d4',
    icon: Upload,
    xPct: 89.2,
    yPx: 150,
    driftX: -4,
    bobY: -7,
    durSec: 6.5,
    delaySec: -1.1,
    kind: 'upload',
  },
  {
    id: 'more',
    domId: 'canvas-quick-more',
    label: 'More',
    tooltip: 'Browse all print, web & social size presets',
    color: '#475569',
    icon: MoreHorizontal,
    xPct: 94.6,
    yPx: 198,
    driftX: -4,
    bobY: -6,
    durSec: 7.4,
    delaySec: -2.6,
    kind: 'more',
  },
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

  // Collapsed by default — never auto-pop out any panel on page load
  const [activeRailPanel, setActiveRailPanel] = useState<DesignRailId | null>(null);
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
  const [showAllRecents, setShowAllRecents] = useState(false);

  // Custom Size & More Presets modals
  const [customModalOpen, setCustomModalOpen] = useState(false);
  const [morePresetsOpen, setMorePresetsOpen] = useState(false);
  const [customW, setCustomW] = useState(1080);
  const [customH, setCustomH] = useState(1080);

  const scrollWrapRef = useRef<HTMLDivElement>(null);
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

  const { galleryCategories, galleryFormats, galleryCategoryCounts } = useMemo(() => {
    const presentSet = new Set<string>();
    const formatSet = new Set<string>();
    const counts = new Map<string, number>();
    for (const entry of catalog) {
      presentSet.add(entry.category);
      counts.set(entry.category, (counts.get(entry.category) ?? 0) + 1);
      const ratio = entry.aspectRatio || entry.aspect_ratio;
      if (ratio) formatSet.add(ratio);
    }
    counts.set('All', catalog.length);
    const corePresent = CORE_TEMPLATE_CATEGORIES.filter((c) => presentSet.has(c));
    const extras = [...presentSet]
      .filter((c) => c !== 'All' && !(CORE_TEMPLATE_CATEGORIES as readonly string[]).includes(c))
      .sort();
    const cats = ['All', ...(corePresent.length > 0 ? corePresent : CORE_TEMPLATE_CATEGORIES), ...extras];
    const fmts = [
      'All',
      ...PREFERRED_GALLERY_FORMATS.filter((f) => formatSet.has(f)),
      ...[...formatSet].filter((f) => !(PREFERRED_GALLERY_FORMATS as readonly string[]).includes(f)).sort(),
    ];
    return { galleryCategories: cats, galleryFormats: fmts, galleryCategoryCounts: counts };
  }, [catalog]);

  const [galleryTier, setGalleryTier] = useState<'all' | 'free' | 'pro'>('all');
  const [proModalTemplate, setProModalTemplate] = useState<string | null>(null);
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [webGpuReady, setWebGpuReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const nav = navigator as Navigator & { gpu?: { requestAdapter: () => Promise<unknown> } };
    if (nav.gpu && typeof nav.gpu.requestAdapter === 'function') {
      nav.gpu
        .requestAdapter()
        .then((adapter) => {
          if (!cancelled) setWebGpuReady(Boolean(adapter));
        })
        .catch(() => {
          if (!cancelled) setWebGpuReady(false);
        });
    }
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditing =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (e.key === 'Escape' && isFullScreen) {
        e.preventDefault();
        setIsFullScreen(false);
        return;
      }
      if (!isEditing && !e.metaKey && !e.ctrlKey && !e.altKey && e.key.toLowerCase() === 'f') {
        e.preventDefault();
        setIsFullScreen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isFullScreen]);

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
      const tierOk = galleryTier === 'all' || entry.tier === galleryTier;
      const qOk =
        !q ||
        entry.title.toLowerCase().includes(q) ||
        entry.category.toLowerCase().includes(q) ||
        entry.source.toLowerCase().includes(q) ||
        ratio.toLowerCase().includes(q) ||
        (entry.tags ?? []).some((t) => t.toLowerCase().includes(q));
      return catOk && fmtOk && typeOk && tierOk && qOk;
    });
  }, [catalog, galleryCategory, galleryFormat, galleryMediaType, galleryTier, deferredGallerySearch]);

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

  const buildEditUrl = (
    projectId: string,
    opts?: { category?: string; mediaType?: 'static' | 'video'; tab?: string },
  ) => {
    const params = new URLSearchParams();
    if (opts?.tab) params.set('tab', opts.tab);
    if (opts?.category && opts.category !== 'All') params.set('category', opts.category);
    if (opts?.mediaType === 'video') params.set('mediaType', 'video');
    const qs = params.toString();
    return `/design/edit/${encodeURIComponent(projectId)}${qs ? `?${qs}` : ''}`;
  };

  const launchNewProject = async (
    name: string,
    document: CanvasDocument,
    opts?: { category?: string; mediaType?: 'static' | 'video'; tab?: string },
  ) => {
    const firstPage = document.pages[0];
    const resolvedCategory =
      opts?.category ||
      document.templateCategory ||
      inferCategoryFromLabelOrSize(name, firstPage?.width, firstPage?.height);
    const resolvedMediaType = opts?.mediaType || document.templateMediaType;
    const enrichedDoc: CanvasDocument = {
      ...document,
      ...(resolvedCategory ? { templateCategory: resolvedCategory } : {}),
      ...(resolvedMediaType ? { templateMediaType: resolvedMediaType } : {}),
    };
    const projectId = createProjectId('canvas');
    await saveProject<CanvasDocument>({
      id: projectId,
      toolId: 'canvas',
      name: name.trim() || 'Untitled Design',
      updatedAt: Date.now(),
      schemaVersion: 2,
      summary: summarizeDoc(enrichedDoc),
      data: enrichedDoc,
    });
    navigate(
      buildEditUrl(projectId, {
        category: resolvedCategory,
        mediaType: resolvedMediaType,
        tab: opts?.tab,
      }),
      {
        state: {
          templateCategory: resolvedCategory,
          templateMediaType: resolvedMediaType,
        },
      },
    );
  };

  const handleLaunchPreset = async (label: string, width: number, height: number) => {
    const doc = createBlankCanvasDocument(width, height, label);
    const category = inferCategoryFromLabelOrSize(label, width, height);
    await launchNewProject(label, doc, { category });
  };

  const handleLaunchTemplate = async (entry: TemplateCatalogEntry) => {
    if (!canAccessTier(entry.tier)) {
      setProModalTemplate(entry.title);
      return;
    }
    setLaunchingTemplateId(entry.id);
    try {
      const loaded = await fetchTemplateDocument(entry);
      if (!loaded) return;
      const instantiated = instantiateTemplateDocument(
        loaded,
        entry.id,
        entry.category,
        entry.type,
      );
      await launchNewProject(entry.title, instantiated, {
        category: entry.category,
        mediaType: entry.type,
        tab: 'design',
      });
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

  const handleRailClick = (id: DesignRailId) => {
    if (id === 'home') {
      setActiveRailPanel(null);
      scrollWrapRef.current?.scrollTo({ top: 0, behavior: 'smooth' });
      return;
    }
    if (id === 'uploads') {
      uploadInputRef.current?.click();
      return;
    }
    if (id === 'text') {
      // Open Design editor directly on the Text tool — never show Text Presets on /design home
      const doc = createBlankCanvasDocument(1080, 1080, 'Typography Design');
      const projectId = createProjectId('canvas');
      void saveProject<CanvasDocument>({
        id: projectId,
        toolId: 'canvas',
        name: 'Typography Design',
        updatedAt: Date.now(),
        schemaVersion: 2,
        summary: summarizeDoc(doc),
        data: doc,
      }).then(() => {
        navigate(`/design/edit/${encodeURIComponent(projectId)}?tab=text`);
      });
      return;
    }
    setActiveRailPanel((prev) => (prev === id ? null : id));
  };

  const renderArcNode = (item: ArcCategoryDef) => {
    const Icon = item.icon;
    const nodeStyle = {
      '--arc-x': `${item.xPct}%`,
      '--arc-y': `${item.yPx}px`,
      '--arc-color': item.color,
      '--arc-drift-x': `${item.driftX}px`,
      '--arc-bob-y': `${item.bobY}px`,
      '--arc-dur': `${item.durSec}s`,
      '--arc-delay': `${item.delaySec}s`,
    } as React.CSSProperties;

    const inner = (
      <>
        <span className="cnvh-arc-badge" aria-hidden="true">
          <Icon size={20} strokeWidth={2.1} />
        </span>
        <span className="cnvh-arc-label">{item.label}</span>
        <span className="cnvh-arc-tooltip" role="tooltip">
          {item.tooltip}
        </span>
      </>
    );

    if (item.kind === 'route' && item.to) {
      return (
        <Link
          key={item.id}
          id={item.domId}
          to={item.to}
          className="cnvh-arc-node"
          style={nodeStyle}
          title={item.tooltip}
          aria-label={`${item.label} — ${item.tooltip}`}
        >
          {inner}
        </Link>
      );
    }

    if (item.kind === 'external' && item.href) {
      return (
        <a
          key={item.id}
          id={item.domId}
          href={item.href}
          target="_blank"
          rel="noopener noreferrer"
          className="cnvh-arc-node"
          style={nodeStyle}
          title={item.tooltip}
          aria-label={`${item.label} — ${item.tooltip}`}
        >
          {inner}
        </a>
      );
    }

    return (
      <button
        key={item.id}
        id={item.domId}
        type="button"
        className="cnvh-arc-node"
        style={nodeStyle}
        title={item.tooltip}
        aria-label={`${item.label} — ${item.tooltip}`}
        onClick={() => {
          if (item.kind === 'preset' && item.preset) {
            void handleLaunchPreset(item.preset.label, item.preset.width, item.preset.height);
          } else if (item.kind === 'custom') {
            setCustomModalOpen(true);
          } else if (item.kind === 'upload') {
            uploadInputRef.current?.click();
          } else if (item.kind === 'more') {
            setMorePresetsOpen(true);
          }
        }}
      >
        {inner}
      </button>
    );
  };

  return (
    <div className={`cnvh-shell-outer ${isFullScreen ? 'cnvh-fullscreen' : ''}`}>
      {isFullScreen && (
        <div
          id="design-home-fullscreen-pill"
          className="cnvh-fs-pill"
          role="toolbar"
          aria-label="Full screen controls"
        >
          <button
            id="design-home-exit-fullscreen-btn"
            type="button"
            className="cnvh-fs-pill-btn"
            onClick={() => setIsFullScreen(false)}
          >
            <Minimize2 size={12} />
            <span>Exit Full Screen</span>
          </button>
          <button
            id="design-home-fs-home-btn"
            type="button"
            className="cnvh-fs-pill-btn"
            onClick={() => navigate('/')}
          >
            <Home size={12} />
            <span>Home</span>
          </button>
        </div>
      )}

      <header
        id="design-home-obsidian-bar"
        className="cnvh-obsidian-topbar"
        aria-label="Gleedwave Design Header"
      >
        <div className="cnvh-obsidian-left">
          <button
            id="design-home-studio-btn"
            type="button"
            className="cnvh-obsidian-btn"
            title="Return to Gleedwave Studio Home (/)"
            onClick={() => navigate('/')}
          >
            <Home size={13} />
            <span>Studio Home</span>
          </button>
          <span className="cnvh-obsidian-title">Gleedwave Design</span>
        </div>

        <div className="cnvh-obsidian-right">
          <span className={`cnvh-engine-pill ${webGpuReady ? 'webgpu' : 'wasm'}`}>
            <Cpu size={11} />
            <span>{webGpuReady ? 'WebGPU Ready' : 'WASM Mode'}</span>
          </span>
          <button
            id="design-home-fullscreen-btn"
            type="button"
            className="cnvh-obsidian-icon-btn"
            title={isFullScreen ? 'Exit Full Screen (Esc)' : 'Full Screen (F)'}
            aria-label={isFullScreen ? 'Exit Full Screen' : 'Enter Full Screen'}
            onClick={() => setIsFullScreen((v) => !v)}
          >
            {isFullScreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>
          <button
            id="design-home-new-btn"
            type="button"
            className="cnvh-obsidian-primary-btn"
            onClick={() => void handleLaunchPreset('Instagram Post', 1080, 1080)}
          >
            <Plus size={13} />
            <span>New Design</span>
          </button>
        </div>
      </header>

      <div className="cnvh-shell">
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

      {/* Narrow Vertical Icon Rail — Collapsed by default, no auto-popup */}
      <aside className="cnvh-rail" aria-label="Design tools rail">
        <nav className="cnvh-rail-list">
          {DESIGN_RAIL_ITEMS.map((item) => {
            const Icon = item.icon;
            const isActive =
              item.id === 'home' ? activeRailPanel === null : activeRailPanel === item.id;
            return (
              <button
                key={item.id}
                id={`design-rail-${item.id}`}
                type="button"
                className={`cnvh-rail-btn ${isActive ? 'active' : ''}`}
                onClick={() => handleRailClick(item.id)}
                title={item.label}
                aria-label={item.label}
                aria-expanded={item.id !== 'home' && item.id !== 'uploads' && item.id !== 'text' ? activeRailPanel === item.id : undefined}
              >
                <span className="cnvh-rail-icon">
                  <Icon size={18} strokeWidth={2} />
                </span>
                <span className="cnvh-rail-label">{item.label}</span>
              </button>
            );
          })}
        </nav>
      </aside>

      {/* Optional Slide-Out Panel — ONLY renders when user explicitly clicks a rail icon */}
      {activeRailPanel && (
        <aside
          id="design-rail-drawer"
          className="cnvh-rail-drawer"
          aria-label={`${activeRailPanel} panel`}
        >
          <div className="cnvh-rail-drawer-head">
            <span className="cnvh-rail-drawer-title">
              {DESIGN_RAIL_ITEMS.find((i) => i.id === activeRailPanel)?.label}
            </span>
            <button
              type="button"
              className="cnvh-rail-drawer-close"
              onClick={() => setActiveRailPanel(null)}
              aria-label="Close panel"
            >
              <X size={15} />
            </button>
          </div>

          <div className="cnvh-rail-drawer-body">
            {activeRailPanel === 'templates' && (
              <div className="cnvh-rail-stack">
                <p className="cnvh-rail-desc">Jump straight to a curated template collection.</p>
                {FEATURED_COLLECTIONS.map((col) => (
                  <button
                    key={col.id}
                    type="button"
                    className="cnvh-rail-item-card"
                    onClick={() => {
                      setActiveRailPanel(null);
                      handleOpenCollection(col);
                    }}
                  >
                    <strong>{col.title}</strong>
                    <span>{col.subtitle}</span>
                  </button>
                ))}
              </div>
            )}

            {activeRailPanel === 'elements' && (
              <div className="cnvh-rail-stack">
                <p className="cnvh-rail-desc">Start a fresh canvas and open the Elements library.</p>
                <button
                  type="button"
                  className="cnvh-rail-item-card"
                  onClick={() => {
                    const doc = createBlankCanvasDocument(1080, 1080, 'Elements Canvas');
                    const projectId = createProjectId('canvas');
                    void saveProject<CanvasDocument>({
                      id: projectId,
                      toolId: 'canvas',
                      name: 'Elements Canvas',
                      updatedAt: Date.now(),
                      schemaVersion: 2,
                      summary: summarizeDoc(doc),
                      data: doc,
                    }).then(() => navigate(`/design/edit/${encodeURIComponent(projectId)}?tab=elements`));
                  }}
                >
                  <strong>Shapes, Stickers &amp; Icons</strong>
                  <span>Open editor on the Elements tab</span>
                </button>
                <button
                  type="button"
                  className="cnvh-rail-item-card"
                  onClick={() => setMorePresetsOpen(true)}
                >
                  <strong>Canvas Size Presets</strong>
                  <span>Pick exact print or social dimensions</span>
                </button>
              </div>
            )}

            {activeRailPanel === 'brand' && (
              <div className="cnvh-rail-stack">
                <p className="cnvh-rail-desc">Manage logos, brand palettes, and font systems shared across Studio.</p>
                <Link to="/brand-kit" className="cnvh-rail-item-card">
                  <strong>Open Brand Kit</strong>
                  <span>Edit colors, logos &amp; typography</span>
                </Link>
                <Link to="/brain" className="cnvh-rail-item-card">
                  <strong>Open Studio Brain</strong>
                  <span>Attach brand context to AI prompts</span>
                </Link>
              </div>
            )}

            {activeRailPanel === 'tools' && (
              <div className="cnvh-rail-stack">
                <p className="cnvh-rail-desc">Launch companion Gleedwave Studio apps.</p>
                <Link to="/photo" className="cnvh-rail-item-card">
                  <strong>Photo Editor</strong>
                  <span>Layers, retouching &amp; color grading</span>
                </Link>
                <Link to="/cut" className="cnvh-rail-item-card">
                  <strong>Cut Video</strong>
                  <span>Multi-track NLE &amp; color grading</span>
                </Link>
                <Link to="/audio" className="cnvh-rail-item-card">
                  <strong>Audio Studio</strong>
                  <span>Multi-track DAW &amp; Web Audio DSP</span>
                </Link>
                <Link to="/board" className="cnvh-rail-item-card">
                  <strong>Whiteboard</strong>
                  <span>Infinite diagrams &amp; brainstorming</span>
                </Link>
                <Link to="/stage" className="cnvh-rail-item-card">
                  <strong>Stage 3D</strong>
                  <span>3D scenes, lighting &amp; PBR paint</span>
                </Link>
                <Link to="/utilities" className="cnvh-rail-item-card">
                  <strong>Studio Utilities</strong>
                  <span>Batch resize, ZIP &amp; captions</span>
                </Link>
              </div>
            )}

            {activeRailPanel === 'projects' && (
              <div className="cnvh-rail-stack">
                <p className="cnvh-rail-desc">
                  {recents.length > 0
                    ? 'Your saved designs on this device.'
                    : 'No saved designs yet.'}
                </p>
                {recents.slice(0, 8).map((proj) => (
                  <button
                    key={proj.id}
                    type="button"
                    className="cnvh-rail-item-card"
                    onClick={() => navigate(`/design/edit/${encodeURIComponent(proj.id)}`)}
                  >
                    <strong>{proj.name}</strong>
                    <span>{formatRelativeTime(proj.updatedAt)}</span>
                  </button>
                ))}
                <button
                  type="button"
                  className="cnvh-link-btn"
                  onClick={() => {
                    setActiveRailPanel(null);
                    recentsSectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
                  }}
                >
                  Jump to all recents
                </button>
              </div>
            )}
          </div>
        </aside>
      )}

      <div ref={scrollWrapRef} className="cnvh-scroll-wrap">
        <div className="cnvh-page">
          {/* 1. Curved Floating Icon Arc Hero Banner */}
          <section className="cnvh-hero" aria-label="Design home hero">
            <div className="cnvh-hero-top">
              <span className="cnvh-hero-kicker">
                <Sparkles size={14} className="cnvh-kicker-spark" />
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

            {/* Wide, smooth upward-curving arc of 12 floating category icons */}
            <div className="cnvh-arc-stage" aria-label="Design categories">
              {/* Faint curved orbital motion lines + tiny sparkle particles */}
              <svg
                className="cnvh-arc-backdrop"
                viewBox="0 0 1000 300"
                preserveAspectRatio="none"
                aria-hidden="true"
              >
                <defs>
                  <linearGradient id="cnvhArcLineGrad" x1="0%" y1="0%" x2="100%" y2="0%">
                    <stop offset="0%" stopColor="currentColor" stopOpacity="0" />
                    <stop offset="20%" stopColor="currentColor" stopOpacity="0.22" />
                    <stop offset="50%" stopColor="currentColor" stopOpacity="0.34" />
                    <stop offset="80%" stopColor="currentColor" stopOpacity="0.22" />
                    <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
                  </linearGradient>
                </defs>
                <path
                  d="M 28 242 Q 500 -42 972 242"
                  fill="none"
                  stroke="url(#cnvhArcLineGrad)"
                  strokeWidth="1.5"
                  strokeDasharray="6 8"
                  className="cnvh-arc-orbit-line"
                />
                <path
                  d="M 78 268 Q 500 10 922 268"
                  fill="none"
                  stroke="url(#cnvhArcLineGrad)"
                  strokeWidth="1"
                  opacity="0.65"
                />
                <g className="cnvh-arc-sparkles">
                  <path d="M 162 56 l 3 7 7 3 -7 3 -3 7 -3 -7 -7 -3 7 -3 z" className="cnvh-spark s1" />
                  <path d="M 332 16 l 2.5 5.5 5.5 2.5 -5.5 2.5 -2.5 5.5 -2.5 -5.5 -5.5 -2.5 5.5 -2.5 z" className="cnvh-spark s2" />
                  <path d="M 636 14 l 3 6.5 6.5 3 -6.5 3 -3 6.5 -3 -6.5 -6.5 -3 6.5 -3 z" className="cnvh-spark s3" />
                  <path d="M 838 66 l 2.5 5.5 5.5 2.5 -5.5 2.5 -2.5 5.5 -2.5 -5.5 -5.5 -2.5 5.5 -2.5 z" className="cnvh-spark s4" />
                  <circle cx="244" cy="120" r="2.2" className="cnvh-spark-dot s2" />
                  <circle cx="518" cy="68" r="2.4" className="cnvh-spark-dot s1" />
                  <circle cx="766" cy="134" r="2.2" className="cnvh-spark-dot s3" />
                  <circle cx="424" cy="86" r="1.8" className="cnvh-spark-dot s4" />
                </g>
              </svg>

              <div className="cnvh-arc-nodes">
                {ARC_CATEGORIES.map((item) => renderArcNode(item))}
              </div>

              <div className="cnvh-hero-center">
                <h1 className="cnvh-hero-title">What will you design today?</h1>
              </div>
            </div>

            {/* Directly underneath the headline: Segmented tab switcher */}
            <div className="cnvh-segmented-tabs" role="tablist" aria-label="Design mode">
              <button
                id="canvas-home-mode-designs"
                type="button"
                role="tab"
                aria-selected={heroMode === 'designs'}
                className={`cnvh-seg-tab ${heroMode === 'designs' ? 'active' : ''}`}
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
                className={`cnvh-seg-tab ${heroMode === 'templates' ? 'active' : ''}`}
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
                className={`cnvh-seg-tab ${heroMode === 'ai' ? 'active' : ''}`}
                onClick={() => handleSelectMode('ai')}
              >
                <Star size={13} fill="currentColor" />
                <span>Gleedwave AI</span>
              </button>
            </div>

            {/* Wide rounded search/prompt bar with soft blue glow */}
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

            {/* Quick suggestion chips */}
            <div className="cnvh-ai-chips" aria-label="Quick design ideas">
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
          </section>

        {/* 2. "See what's new" Auto-Scrolling Featured Template Collections */}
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
              <span>{galleryOpen ? 'Hide template gallery' : 'Browse all templates'}</span>
              <ArrowRight size={13} />
            </button>
          </div>

          <div
            className="cnvh-collections-marquee"
            aria-label="Featured collections carousel"
          >
            <div className="cnvh-collections-track">
              {[0, 1].map((loopIdx) => (
                <div
                  key={loopIdx}
                  className="cnvh-collections-group"
                  aria-hidden={loopIdx === 1 ? 'true' : undefined}
                >
                  {FEATURED_COLLECTIONS.map((col) => {
                    const { samples } = getCollectionMeta(col);
                    const isSelected = activeCollectionId === col.id && galleryOpen;
                    return (
                      <button
                        key={`${col.id}-${loopIdx}`}
                        id={loopIdx === 0 ? `canvas-collection-${col.id}` : undefined}
                        type="button"
                        tabIndex={loopIdx === 1 ? -1 : undefined}
                        className={`cnvh-collection-card ${isSelected ? 'active' : ''}`}
                        style={{ background: col.bg, color: col.ink }}
                        onClick={() => handleOpenCollection(col)}
                      >
                        <div className="cnvh-collection-head">
                          <span className="cnvh-collection-title">{col.title}</span>
                          <span className="cnvh-collection-sub">{col.subtitle}</span>
                        </div>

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
              ))}
            </div>
          </div>
        </section>

        {/* 3. "Recents" Compact 2-Row Grid / List Section (directly under "See what's new") */}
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
                Pick any template below, type an idea into Gleedwave AI, or start with a blank design.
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
            <>
              <div className="cnvh-recents-grid">
                {(showAllRecents ? visibleRecents : visibleRecents.slice(0, 8)).map((proj) => {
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
                          const cat =
                            doc?.templateCategory ||
                            inferCategoryFromLabelOrSize(
                              proj.name,
                              firstPage?.width,
                              firstPage?.height,
                            );
                          navigate(
                            buildEditUrl(proj.id, {
                              category: cat,
                              mediaType: doc?.templateMediaType,
                            }),
                          );
                        }
                      }}
                    >
                      <div className="cnvh-recent-thumb">
                        {firstPage ? (
                          <PageThumbnail page={firstPage} maxWidth={164} maxHeight={96} />
                        ) : (
                          <LayoutTemplate size={22} color="#94a3b8" />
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
                            Edited {formatRelativeTime(proj.updatedAt)}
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
              {visibleRecents.length > 8 && (
                <div className="cnvh-recents-footer">
                  <button
                    type="button"
                    className="cnvh-link-btn"
                    onClick={() => setShowAllRecents((v) => !v)}
                  >
                    {showAllRecents ? 'Show less' : 'Show more'}
                  </button>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="cnvh-recents-list">
                {(showAllRecents ? visibleRecents : visibleRecents.slice(0, 8)).map((proj) => {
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
                          Edited {formatRelativeTime(proj.updatedAt)}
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
              {visibleRecents.length > 8 && (
                <div className="cnvh-recents-footer">
                  <button
                    type="button"
                    className="cnvh-link-btn"
                    onClick={() => setShowAllRecents((v) => !v)}
                  >
                    {showAllRecents ? 'Show less' : 'Show more'}
                  </button>
                </div>
              )}
            </>
          )}
        </section>

        {/* 4. Searchable, Paginated R2 Template Gallery */}
        {galleryOpen && (
          <section className="cnvh-section" aria-label="Template gallery">
            <div ref={galleryRef} id="canvas-home-template-gallery" className="cnvh-gallery-panel">
              <div className="cnvh-gallery-toolbar">
                <div className="cnvh-gallery-chips" role="tablist" aria-label="Template categories">
                  {galleryCategories.map((cat) => {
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
                              : cat === 'Presentation Slide'
                                ? Presentation
                                : cat === 'YouTube Thumbnail'
                                  ? Play
                                  : cat === 'Instagram Post' || cat === 'Instagram/TikTok Story'
                                    ? ImageIcon
                                    : Shapes;
                    const count = galleryCategoryCounts.get(cat);
                    return (
                      <button
                        key={cat}
                        id={`canvas-home-cat-${slug}`}
                        type="button"
                        role="tab"
                        aria-selected={galleryCategory === cat}
                        data-category={cat}
                        className={`cnvh-cat-chip ${galleryCategory === cat ? 'active' : ''}`}
                        onClick={() => {
                          setGalleryCategory(cat);
                          setGalleryPage(1);
                          setActiveCollectionId(null);
                        }}
                      >
                        <CatIcon size={13} aria-hidden="true" />
                        <span>{cat}</span>
                        {typeof count === 'number' && count > 0 && (
                          <span className="cnvh-cat-chip-count">({count})</span>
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

                  <div className="cnvh-tier-filter-row" role="group" aria-label="Filter templates by tier">
                    {(
                      [
                        ['all', 'All'],
                        ['free', 'Free'],
                        ['pro', 'Pro'],
                      ] as const
                    ).map(([tierVal, label]) => (
                      <button
                        key={tierVal}
                        id={`canvas-home-tier-${tierVal}`}
                        type="button"
                        className={`cnvh-tier-pill ${galleryTier === tierVal ? 'active' : ''}`}
                        onClick={() => {
                          setGalleryTier(tierVal);
                          setGalleryPage(1);
                        }}
                      >
                        {tierVal === 'pro' && <Crown size={11} />}
                        <span>{label}</span>
                      </button>
                    ))}
                  </div>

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
                          data-tier={entry.tier}
                          onClick={() => void handleLaunchTemplate(entry)}
                        >
                          <div className="cnvh-tpl-preview">
                            <TemplateMediaThumb entry={entry} />
                            <span className="cnvh-tpl-source">{entry.aspect_ratio}</span>
                            {entry.tier === 'pro' && (
                              <span className="cnvh-tpl-pro-pill" title="Gleedwave Pro template">
                                <Crown size={10} />
                                <span>Pro</span>
                              </span>
                            )}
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
                          Page {safeGalleryPage}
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
          </section>
        )}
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

      <ProUpgradeModal
        open={Boolean(proModalTemplate)}
        templateTitle={proModalTemplate ?? undefined}
        onClose={() => setProModalTemplate(null)}
      />
    </div>
    </div>
  );
}
