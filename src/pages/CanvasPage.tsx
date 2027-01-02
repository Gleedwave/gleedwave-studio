import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import {
  ArrowLeft,
  Home,
  Undo2,
  Redo2,
  ChevronDown,
  Maximize2,
  Minimize2,
  Check,
  Loader2,
  CloudUpload,
  FileImage,
  FileCode2,
  FileText,
  SlidersHorizontal,
  Moon,
  Sun,
  Image as ImageIcon,
  Scissors,
  Sparkles,
  RotateCcw,
  Cpu,
  Download,
} from 'lucide-react';
import { useStudioProject } from '../utils/projectStore';
import { useBrainStore } from '../utils/brainStore';
import {
  consumeStudioHandoff,
  createStudioHandoff,
  handoffPayloadToFile,
  saveBlobToGleedwaveDrive,
} from '../lib/studioHandoff';
import {
  fetchStockPhotoAsDataUrl,
  notifyStockPhotoInserted,
  type StockPhoto,
} from '../lib/stockPhotos';
import {
  CANVAS_SIZE_PRESETS,
  DEFAULT_FILTERS,
  FONT_OPTIONS,
  createId,
  normalizeCanvasDocument,
  type CanvasDocument,
  type CanvasLayer,
  type CanvasPageData,
  type ExportFormat,
  type PageBackground,
  type QuickFillPalettePreset,
  type StarterTemplate,
  type UploadedAsset,
} from '../components/canvas/types';
import {
  createDocumentFromTemplate,
  createInitialCanvasDocument,
  type ElementCatalogItem,
  type FontPairingPreset,
} from '../components/canvas/templates';
import {
  fetchTemplateDocument,
  fetchTemplatesIndex,
  inferCategoryFromLabelOrSize,
  instantiateTemplateDocument,
  type TemplateCatalogEntry,
} from '../components/canvas/templateCatalog';
import {
  deleteCanvasAsset,
  ingestImageFile,
  ingestVideoFile,
  isVideoFile,
  loadCanvasAssets,
} from '../components/canvas/canvasStorage';
import {
  renderPagesToPdfBlob,
  renderPageToBlob,
  renderPageToCanvas,
  triggerBlobDownload,
} from '../components/canvas/renderer';
import { LeftAssetRail, type LeftRailTab } from '../components/canvas/LeftAssetRail';
import { TopPropertyBar, type AlignEdge } from '../components/canvas/TopPropertyBar';
import { ArtboardStage } from '../components/canvas/ArtboardStage';
import { ExportModal } from '../components/canvas/ExportModal';
import { SmartTrendInspector } from '../components/canvas/SmartTrendInspector';
import { QuickFillInspector } from '../components/canvas/QuickFillInspector';
import { RightContextInspector } from '../components/canvas/RightContextInspector';
import {
  DEFAULT_DRAW_TOOL_STATE,
  type DrawToolState,
} from '../components/canvas/drawBrushEngine';
import {
  fetchLogoMarkSvg,
  renderEditableLetterMarkSvg,
  type LogoMarkItem,
} from '../utils/logoMarksLibrary';
import {
  ensureFontLoaded,
  extractPrimaryFontFamily,
} from '../utils/fontLibrary';
import type {
  CircularSealBadgeConfig,
  InterlockingMonogramConfig,
} from '../components/canvas/types';
import {
  analyzePhotoForSmartTrends,
  createSampleEditorialPortraitDataUrl,
  getContrastTextColor,
  sampleRegionContrastColor,
  type SmartPhotoAnalysis,
} from '../components/canvas/smartPhotoAnalyzer';
import {
  buildR2SmartTrendExportBundle,
  buildSmartTrendPage,
  createDefaultSmartTrendParams,
  getSmartTrendMeta,
  type SmartTrendAspect,
  type SmartTrendParams,
  type SmartTrendTemplateId,
} from '../components/canvas/smartTrendTemplates';
import {
  removeBackgroundClientSide,
  type BackgroundRemovalProgress,
} from '../utils/backgroundRemoval';
import { canAccessTier } from '../utils/entitlements';
import { ProUpgradeModal } from '../components/canvas/ProUpgradeModal';
import { preloadGoogleFonts } from '../lib/googleFonts';
import type { TextPreset } from '../lib/textPresets';
import type { VectorBooleanOp } from '../design/vectorBooleans';
import '../components/canvas/canvas.css';

const MAX_HISTORY = 50;
const DRIVE_API_URL = (import.meta.env.VITE_DRIVE_API_URL as string | undefined)?.trim() ?? '';

const FEATURED_SIZE_IDS = new Set([
  'ig-post',
  'story-reel',
  'yt-thumb',
  'slide-deck',
  'a4',
  'ig-portrait',
  'poster',
]);

export default function CanvasPage() {
  const { projectId: routeProjectId } = useParams<{ projectId?: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const routeState =
    (location.state as { templateCategory?: string; templateMediaType?: 'static' | 'video' } | null) ??
    null;
  const { activeKit } = useBrainStore();
  const initialDoc = useMemo(() => createInitialCanvasDocument(), []);

  const normalize = useCallback(
    (raw: unknown) => normalizeCanvasDocument(raw, createInitialCanvasDocument()),
    [],
  );

  const {
    projectName,
    setProjectName,
    data: doc,
    setData: setDoc,
    saveStatus,
  } = useStudioProject<CanvasDocument>({
    toolId: 'canvas',
    defaultName: 'Untitled Design',
    initialData: initialDoc,
    explicitProjectId: routeProjectId,
    schemaVersion: 2,
    normalize,
    getSummary: (d) => {
      const p = d.pages[0];
      return p
        ? `${p.width}×${p.height} · ${d.pages.length} ${d.pages.length === 1 ? 'page' : 'pages'}`
        : 'Design';
    },
  });

  const [leftTab, setLeftTab] = useState<LeftRailTab | null>(() => {
    const requested = searchParams.get('tab') as LeftRailTab | null;
    const valid: LeftRailTab[] = [
      'design',
      'trends',
      'brand',
      'elements',
      'photos',
      'mockups',
      'text',
      'uploads',
      'background',
      'layers',
    ];
    return requested && valid.includes(requested) ? requested : null;
  });
  const [darkSurround, setDarkSurround] = useState(true);
  const [showCheckerboard, setShowCheckerboard] = useState(false);
  const [showGuides, setShowGuides] = useState(false);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [isFullScreen, setIsFullScreen] = useState(false);
  const [webGpuReady, setWebGpuReady] = useState(false);
  const [zoomSelectValue, setZoomSelectValue] = useState<'fit' | '50' | '100' | '200'>('fit');
  const [externalZoomCommand, setExternalZoomCommand] = useState<{
    mode: 'fit' | 'manual';
    scale?: number;
    seq: number;
  } | null>(null);
  const [bgRemovalBusyLayerId, setBgRemovalBusyLayerId] = useState<string | null>(null);
  const [bgRemovalStatus, setBgRemovalStatus] = useState<string | null>(null);
  const [proModalTemplate, setProModalTemplate] = useState<string | null>(null);

  // Detect real browser WebGPU support (strictly client-side)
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

  // Smart Trend Templates Engine state (cached client-side analysis + live right inspector)
  const [activeSmartTrendId, setActiveSmartTrendId] = useState<SmartTrendTemplateId | null>(null);
  const [smartTrendInspectorOpen, setSmartTrendInspectorOpen] = useState(false);
  const [quickFillOpen, setQuickFillOpen] = useState(false);
  const [rightPanelOverride, setRightPanelOverride] = useState<'auto' | 'quickfill' | 'closed'>('auto');
  const [ctxSearchFocusSeq, setCtxSearchFocusSeq] = useState(0);
  const [drawState, setDrawState] = useState<DrawToolState>(DEFAULT_DRAW_TOOL_STATE);
  const collageBaseRectsRef = useRef<Map<string, { x: number; y: number; w: number; h: number }>>(new Map());
  const quickFillLastTemplateRef = useRef<string | undefined>(undefined);
  const [smartTrendAnalysis, setSmartTrendAnalysis] = useState<SmartPhotoAnalysis | null>(null);
  const [smartTrendProgress, setSmartTrendProgress] =
    useState<BackgroundRemovalProgress | null>(null);
  const [smartTrendParams, setSmartTrendParams] = useState<SmartTrendParams>(() =>
    createDefaultSmartTrendParams(
      'smart-trend-text-behind',
      {
        dominant: '#4a6b8a',
        mutedBg: '#eeebe4',
        accent: '#c2410c',
        darkText: '#14181f',
        lightText: '#faf9f6',
      },
      '4:5',
    ),
  );

  // Top bar dropdowns & modals
  const [resizeMenuOpen, setResizeMenuOpen] = useState(false);
  const [shareMenuOpen, setShareMenuOpen] = useState(false);
  const [handoffBusy, setHandoffBusy] = useState(false);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportModalFormat, setExportModalFormat] = useState<ExportFormat>('png');
  const [customW, setCustomW] = useState(1080);
  const [customH, setCustomH] = useState(1080);
  const [scaleLayersOnResize, setScaleLayersOnResize] = useState(true);
  const [quickToast, setQuickToast] = useState<string | null>(null);

  // External R2-ready template catalog (Canvix + OpenTempl)
  const [catalogEntries, setCatalogEntries] = useState<TemplateCatalogEntry[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [loadingTemplateId, setLoadingTemplateId] = useState<string | null>(null);

  // IndexedDB uploads
  const [uploads, setUploads] = useState<UploadedAsset[]>([]);

  // History (Undo / Redo) + Clipboard
  const [past, setPast] = useState<CanvasDocument[]>([]);
  const [future, setFuture] = useState<CanvasDocument[]>([]);
  const clipboardRef = useRef<CanvasLayer[]>([]);
  const liveSnapshotBeforeDragRef = useRef<CanvasDocument | null>(null);
  const consumedHandoffIdRef = useRef<string | null>(null);
  const docRef = useRef(doc);
  useEffect(() => {
    docRef.current = doc;
  }, [doc]);

  // Preload any Google Fonts used on Canvas pages or the active Brand Kit (COEP-safe CORS)
  useEffect(() => {
    const families: string[] = [activeKit.fonts.heading, activeKit.fonts.body];
    for (const p of doc.pages) {
      for (const layer of p.layers) {
        if (layer.kind === 'text' && layer.fontFamily) {
          families.push(layer.fontFamily);
        }
      }
    }
    preloadGoogleFonts(families);
  }, [doc.pages, activeKit]);

  const showToast = useCallback((msg: string) => {
    setQuickToast(msg);
    window.setTimeout(() => {
      setQuickToast((cur) => (cur === msg ? null : cur));
    }, 3200);
  }, []);

  // Consume incoming cross-app handoff (?handoff=<id>) from Cut or Photo
  const isMountedRef = useRef(true);
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
    };
  }, []);

  const handoffIdParam = searchParams.get('handoff');
  useEffect(() => {
    if (!handoffIdParam || consumedHandoffIdRef.current === handoffIdParam) return;
    consumedHandoffIdRef.current = handoffIdParam;

    void consumeStudioHandoff(handoffIdParam).then(async (payload) => {
      if (!isMountedRef.current) return;
      if (!payload) {
        const nextParams = new URLSearchParams(window.location.search);
        nextParams.delete('handoff');
        setSearchParams(nextParams, { replace: true });
        return;
      }

      const file = handoffPayloadToFile(payload);
      const asset = await ingestImageFile(file, 'upload');
      if (!isMountedRef.current) return;
      setUploads((prev) => [asset, ...prev]);

      const baseTitle = payload.name.replace(/\.[^.]+$/, '') || 'Studio Handoff';
      const asBackground = payload.mode === 'background';
      const currentPage =
        docRef.current.pages.find((p) => p.id === docRef.current.activePageId) ??
        docRef.current.pages[0];
      const targetW = asBackground
        ? Math.max(640, Math.min(1920, payload.width || asset.width || 1280))
        : currentPage?.width ?? 1080;
      const targetH = asBackground
        ? Math.max(360, Math.min(1920, payload.height || asset.height || 720))
        : currentPage?.height ?? 1080;

      const layerId = createId('img');
      if (asBackground) {
        const bgLayer: CanvasLayer = {
          id: layerId,
          kind: 'image',
          name: `${baseTitle} (Frame BG)`,
          x: 0,
          y: 0,
          w: targetW,
          h: targetH,
          rotation: 0,
          opacity: 1,
          visible: true,
          locked: false,
          src: asset.dataUrl,
          assetId: asset.id,
          fit: 'cover',
          radius: 0,
          flipH: false,
          flipV: false,
          filters: { ...DEFAULT_FILTERS },
        };
        setDoc((prev) => ({
          ...prev,
          pages: prev.pages.map((p) =>
            p.id === prev.activePageId
              ? {
                  ...p,
                  width: targetW,
                  height: targetH,
                  layers: [bgLayer, ...p.layers.filter((l) => l.name !== bgLayer.name)],
                }
              : p,
          ),
        }));
        setProjectName(`${baseTitle} Thumbnail`);
        setSelectedIds([layerId]);
        showToast(
          `Placed ${payload.sourceTool.toUpperCase()} frame as Design background (${targetW}×${targetH}).`,
        );
      } else {
        const ratio = asset.width > 0 && asset.height > 0 ? asset.width / asset.height : 1;
        const maxDim = Math.round(Math.min(targetW, targetH) * 0.72);
        const w = ratio >= 1 ? maxDim : Math.round(maxDim * ratio);
        const h = ratio >= 1 ? Math.round(maxDim / ratio) : maxDim;
        const imgLayer: CanvasLayer = {
          id: layerId,
          kind: 'image',
          name: baseTitle,
          x: Math.round((targetW - w) / 2),
          y: Math.round((targetH - h) / 2),
          w: Math.max(80, w),
          h: Math.max(80, h),
          rotation: 0,
          opacity: 1,
          visible: true,
          locked: false,
          src: asset.dataUrl,
          assetId: asset.id,
          fit: 'cover',
          radius: 16,
          flipH: false,
          flipV: false,
          filters: { ...DEFAULT_FILTERS },
        };
        setDoc((prev) => ({
          ...prev,
          pages: prev.pages.map((p) =>
            p.id === prev.activePageId ? { ...p, layers: [...p.layers, imgLayer] } : p,
          ),
        }));
        setSelectedIds([layerId]);
        showToast(`Loaded "${baseTitle}" from ${payload.sourceTool.toUpperCase()} into Design.`);
      }

      const nextParams = new URLSearchParams(window.location.search);
      nextParams.delete('handoff');
      setSearchParams(nextParams, { replace: true });
    });
  }, [handoffIdParam, setSearchParams, setDoc, setProjectName, showToast]);

  useEffect(() => {
    let mounted = true;
    void loadCanvasAssets().then((assets) => {
      if (mounted) setUploads(assets);
    });
    void fetchTemplatesIndex().then((entries) => {
      if (!mounted) return;
      setCatalogEntries(entries);
      setCatalogLoading(false);
    });
    return () => {
      mounted = false;
    };
  }, []);

  // Close top dropdowns on outside click
  useEffect(() => {
    if (!resizeMenuOpen && !shareMenuOpen) return;
    const onDown = () => {
      setResizeMenuOpen(false);
      setShareMenuOpen(false);
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, [resizeMenuOpen, shareMenuOpen]);

  const activePage: CanvasPageData =
    doc.pages.find((p) => p.id === doc.activePageId) ?? doc.pages[0];

  const matchedCatalogEntry = useMemo(
    () => (doc.templateId ? catalogEntries.find((e) => e.id === doc.templateId) : undefined),
    [catalogEntries, doc.templateId],
  );

  const urlCategoryParam = searchParams.get('category')?.trim() || undefined;
  const urlMediaTypeParam = searchParams.get('mediaType')?.trim() || undefined;

  const activeDocumentCategory = useMemo(() => {
    if (urlCategoryParam) return urlCategoryParam;
    if (routeState?.templateCategory && routeState.templateCategory !== 'All') {
      return routeState.templateCategory;
    }
    if (doc.templateCategory && doc.templateCategory !== 'All') {
      return doc.templateCategory;
    }
    if (matchedCatalogEntry?.category) {
      return matchedCatalogEntry.category;
    }
    return inferCategoryFromLabelOrSize(projectName, activePage.width, activePage.height);
  }, [
    urlCategoryParam,
    routeState?.templateCategory,
    doc.templateCategory,
    matchedCatalogEntry?.category,
    projectName,
    activePage.width,
    activePage.height,
  ]);

  const activeDocumentMediaType = useMemo<'all' | 'static' | 'video'>(() => {
    if (urlMediaTypeParam === 'video') return 'video';
    if (routeState?.templateMediaType === 'video') return 'video';
    if (doc.templateMediaType === 'video') return 'video';
    if (matchedCatalogEntry?.type === 'video') return 'video';
    return 'all';
  }, [
    urlMediaTypeParam,
    routeState?.templateMediaType,
    doc.templateMediaType,
    matchedCatalogEntry?.type,
  ]);

  // Keep ?category= in the URL so refreshing /design/edit preserves the context-aware filter
  useEffect(() => {
    if (!activeDocumentCategory) return;
    if (urlCategoryParam === activeDocumentCategory) return;
    if (urlCategoryParam === 'All') return;
    const next = new URLSearchParams(window.location.search);
    next.set('category', activeDocumentCategory);
    if (activeDocumentMediaType === 'video') {
      next.set('mediaType', 'video');
    }
    setSearchParams(next, { replace: true });
  }, [activeDocumentCategory, activeDocumentMediaType, urlCategoryParam, setSearchParams]);

  const handleTemplateCategoryChange = useCallback(
    (category: string) => {
      const next = new URLSearchParams(window.location.search);
      if (category === 'All') {
        next.set('category', 'All');
      } else {
        next.set('category', category);
      }
      setSearchParams(next, { replace: true });
    },
    [setSearchParams],
  );

  const selectedLayers = useMemo(
    () => activePage.layers.filter((l) => selectedIds.includes(l.id)),
    [activePage.layers, selectedIds],
  );

  const commitDocChange = useCallback(
    (updater: (prev: CanvasDocument) => CanvasDocument) => {
      setDoc((prev) => {
        const next = updater(prev);
        if (next === prev) return prev;
        setPast((h) => [...h.slice(-(MAX_HISTORY - 1)), structuredClone(prev)]);
        setFuture([]);
        return next;
      });
    },
    [setDoc],
  );

  const updateActivePageLayersLive = useCallback(
    (updater: (layers: CanvasLayer[]) => CanvasLayer[]) => {
      if (!liveSnapshotBeforeDragRef.current) {
        liveSnapshotBeforeDragRef.current = structuredClone(docRef.current);
      }
      setDoc((prev) => ({
        ...prev,
        pages: prev.pages.map((p) =>
          p.id === prev.activePageId ? { ...p, layers: updater(p.layers) } : p,
        ),
      }));
    },
    [setDoc],
  );

  const finalizeLiveLayersChange = useCallback(() => {
    const snap = liveSnapshotBeforeDragRef.current;
    liveSnapshotBeforeDragRef.current = null;
    if (snap) {
      setPast((h) => [...h.slice(-(MAX_HISTORY - 1)), snap]);
      setFuture([]);
    }
  }, []);

  const handleUndo = useCallback(() => {
    setPast((prevPast) => {
      if (prevPast.length === 0) return prevPast;
      const previous = prevPast[prevPast.length - 1];
      setFuture((f) => [structuredClone(docRef.current), ...f.slice(0, MAX_HISTORY - 1)]);
      setDoc(previous);
      setSelectedIds([]);
      return prevPast.slice(0, -1);
    });
  }, [setDoc]);

  const handleRedo = useCallback(() => {
    setFuture((prevFuture) => {
      if (prevFuture.length === 0) return prevFuture;
      const [next, ...rest] = prevFuture;
      setPast((h) => [...h.slice(-(MAX_HISTORY - 1)), structuredClone(docRef.current)]);
      setDoc(next);
      setSelectedIds([]);
      return rest;
    });
  }, [setDoc]);

  const updateActivePage = useCallback(
    (updater: (page: CanvasPageData) => CanvasPageData) => {
      commitDocChange((prev) => ({
        ...prev,
        pages: prev.pages.map((p) => (p.id === prev.activePageId ? updater(p) : p)),
      }));
    },
    [commitDocChange],
  );

  // ---- Templates (Catalog + Built-in) ----

  const handleSelectCatalogTemplate = async (entry: TemplateCatalogEntry) => {
    if (!canAccessTier(entry.tier)) {
      setProModalTemplate(entry.title);
      return;
    }
    setLoadingTemplateId(entry.id);
    try {
      const loaded = await fetchTemplateDocument(entry);
      if (!loaded) {
        showToast(`Could not load template "${entry.title}".`);
        return;
      }
      const instantiated = instantiateTemplateDocument(
        loaded,
        entry.id,
        entry.category,
        entry.type,
      );
      commitDocChange(() => instantiated);
      setProjectName(entry.title);
      setSelectedIds([]);
      collageBaseRectsRef.current.clear();
      if (instantiated.quickFill && typeof window !== 'undefined' && window.innerWidth >= 900) {
        setQuickFillOpen(true);
      } else {
        setQuickFillOpen(false);
      }
      const next = new URLSearchParams(window.location.search);
      next.set('category', entry.category);
      if (entry.type === 'video') next.set('mediaType', 'video');
      else next.delete('mediaType');
      setSearchParams(next, { replace: true });
    } finally {
      setLoadingTemplateId(null);
    }
  };

  // Auto-open Quick Fill when navigating directly to a starter-pack project on desktop
  useEffect(() => {
    if (doc.templateId && doc.templateId !== quickFillLastTemplateRef.current) {
      quickFillLastTemplateRef.current = doc.templateId;
      collageBaseRectsRef.current.clear();
      if (doc.quickFill && typeof window !== 'undefined' && window.innerWidth >= 900) {
        setQuickFillOpen(true);
      }
    }
  }, [doc.templateId, doc.quickFill]);

  const handleQuickFillApplyPalette = (pal: QuickFillPalettePreset) => {
    commitDocChange((prev) => ({
      ...prev,
      pages: prev.pages.map((p) => {
        if (p.id !== activePage.id) return p;
        const nextBg: PageBackground =
          p.background.mode === 'transparent'
            ? { ...p.background, colorA: pal.bg, colorB: pal.bgEnd ?? pal.bg }
            : {
                ...p.background,
                mode: pal.bgEnd ? 'linear' : 'solid',
                colorA: pal.bg,
                colorB: pal.bgEnd ?? pal.bg,
              };
        const nextLayers = p.layers.map((l) => {
          const role = l.smartRole || '';
          if (role === 'logo-brand' || role === 'logo-monogram') {
            return { ...l, color: pal.ink };
          }
          if (role === 'logo-tagline') {
            return { ...l, color: pal.muted ?? pal.accent };
          }
          if (role === 'logo-frame') {
            return {
              ...l,
              stroke: l.stroke && l.stroke !== 'transparent' ? pal.primary : l.stroke,
              fill: l.fill && l.fill !== 'transparent' && l.fill !== '#ffffff' ? pal.primary : l.fill,
            };
          }
          if (role === 'logo-accent' || role === 'flyer-accent') {
            return {
              ...l,
              fill: l.fill && l.fill !== 'transparent' ? pal.accent : l.fill,
              stroke: l.stroke && l.stroke !== 'transparent' ? pal.accent : l.stroke,
            };
          }
          if (role === 'logo-icon') {
            const oldPrimary = l.fill || '#0f172a';
            const updatedSvg =
              l.customSvg && !/\bcurrentColor\b/i.test(l.customSvg)
                ? l.customSvg.split(oldPrimary).join(pal.primary)
                : l.customSvg;
            return { ...l, fill: pal.primary, customSvg: updatedSvg };
          }
          if (role === 'logo-badge') {
            return { ...l, fill: pal.primary };
          }
          if (role === 'logo-monogram-svg' && l.interlockingMonogram) {
            return {
              ...l,
              fill: pal.primary,
              interlockingMonogram: {
                ...l.interlockingMonogram,
                cutoutColor: p.background.mode === 'transparent' ? 'transparent' : pal.bg,
              },
            };
          }
          if (role === 'flyer-card' && pal.card) {
            return { ...l, fill: pal.card };
          }
          if (role === 'flyer-headline') {
            return { ...l, color: pal.ink };
          }
          if (role === 'flyer-subheadline') {
            return { ...l, color: pal.muted ?? pal.ink };
          }
          if (role === 'flyer-contact') {
            return { ...l, color: pal.accent };
          }
          return l;
        });
        return { ...p, background: nextBg, layers: nextLayers };
      }),
    }));
    showToast(`Applied ${pal.name} palette`);
  };

  const handleQuickFillSwapLogoMark = async (mark: LogoMarkItem) => {
    const svg = await fetchLogoMarkSvg(mark.url);
    if (!svg) {
      showToast(`Could not load "${mark.name}" mark.`);
      return;
    }
    const isEditableLetter =
      mark.kind === 'editable-letter-mark' || svg.includes('{{LETTER}}');

    // Derive initial letter from the page's brand text if available
    const brandLayer = activePage.layers.find((l) => l.smartRole === 'logo-brand');
    const brandInitial =
      brandLayer?.text
        ?.trim()
        .replace(/[^A-Za-z0-9]/g, '')
        .slice(0, 1)
        .toUpperCase() ||
      mark.defaultLetter ||
      'A';
    const letterFontFamily =
      mark.defaultFontFamily || '"Playfair Display", Georgia, serif';

    if (isEditableLetter) {
      const primaryFam = extractPrimaryFontFamily(letterFontFamily);
      if (primaryFam) void ensureFontLoaded(primaryFam, 600);
    }

    commitDocChange((prev) => ({
      ...prev,
      pages: prev.pages.map((p) => {
        if (p.id !== activePage.id) return p;
        return {
          ...p,
          layers: p.layers.map((l) => {
            if (l.smartRole !== 'logo-icon') return l;
            if (isEditableLetter) {
              const nextLetter = l.editableLetterMark?.letter || brandInitial;
              const nextFont = l.editableLetterMark?.fontFamily || letterFontFamily;
              const editableLetterMark = {
                templateSvg: svg,
                letter: nextLetter,
                fontFamily: nextFont,
              };
              return {
                ...l,
                kind: 'shape' as const,
                shapeType: 'custom-svg' as const,
                name: mark.name,
                logoMarkId: mark.id,
                logoMarkUrl: mark.url,
                editableLetterMark,
                interlockingMonogram: undefined,
                customSvg: renderEditableLetterMarkSvg(editableLetterMark, l.id),
                fill: l.fill || '#0f172a',
              };
            }
            return {
              ...l,
              kind: 'shape' as const,
              shapeType: 'custom-svg' as const,
              name: mark.name,
              logoMarkId: mark.id,
              logoMarkUrl: mark.url,
              editableLetterMark: undefined,
              interlockingMonogram: undefined,
              customSvg: svg,
              // Preserve active palette color (fill) so currentColor recolors immediately
              fill: l.fill || '#0f172a',
            };
          }),
        };
      }),
    }));
    showToast(`Swapped mark to ${mark.name}`);
  };

  const handleQuickFillUpdateCircularBadge = (
    layerId: string,
    patch: Partial<CircularSealBadgeConfig>,
  ) => {
    commitDocChange((prev) => ({
      ...prev,
      pages: prev.pages.map((p) => {
        if (p.id !== activePage.id) return p;
        return {
          ...p,
          layers: p.layers.map((l) =>
            l.id === layerId && l.circularBadge
              ? { ...l, circularBadge: { ...l.circularBadge, ...patch } }
              : l,
          ),
        };
      }),
    }));
  };

  const handleQuickFillUpdateMonogram = (
    layerId: string,
    patch: Partial<InterlockingMonogramConfig>,
  ) => {
    commitDocChange((prev) => ({
      ...prev,
      pages: prev.pages.map((p) => {
        if (p.id !== activePage.id) return p;
        return {
          ...p,
          layers: p.layers.map((l) =>
            l.id === layerId && l.interlockingMonogram
              ? { ...l, interlockingMonogram: { ...l.interlockingMonogram, ...patch } }
              : l,
          ),
        };
      }),
    }));
  };

  const handleQuickFillToggleTransparentBg = (transparent: boolean) => {
    setShowCheckerboard(transparent);
    commitDocChange((prev) => ({
      ...prev,
      pages: prev.pages.map((p) => {
        if (p.id !== activePage.id) return p;
        return {
          ...p,
          background: {
            ...p.background,
            mode: transparent ? 'transparent' : 'solid',
          },
          layers: p.layers.map((l) => {
            if (l.smartRole === 'logo-bg-decor') {
              return { ...l, visible: !transparent };
            }
            if (l.smartRole === 'logo-monogram-svg' && l.interlockingMonogram) {
              return {
                ...l,
                interlockingMonogram: {
                  ...l.interlockingMonogram,
                  cutoutColor: transparent ? 'transparent' : p.background.colorA,
                },
              };
            }
            return l;
          }),
        };
      }),
    }));
  };

  const handleQuickFillReplaceSlotFile = async (layerId: string, file: File) => {
    try {
      const asset = await ingestImageFile(file, 'upload');
      setUploads((prev) => [asset, ...prev.filter((u) => u.id !== asset.id)]);
      commitDocChange((prev) => ({
        ...prev,
        pages: prev.pages.map((p) =>
          p.id !== activePage.id
            ? p
            : {
                ...p,
                layers: p.layers.map((l) =>
                  l.id === layerId
                    ? { ...l, kind: 'image' as const, src: asset.dataUrl, fit: 'cover' as const }
                    : l,
                ),
              },
        ),
      }));
      showToast(`Updated photo slot`);
    } catch {
      showToast('Could not read selected image');
    }
  };

  const handleQuickFillReplaceSlotUrl = (layerId: string, src: string) => {
    commitDocChange((prev) => ({
      ...prev,
      pages: prev.pages.map((p) =>
        p.id !== activePage.id
          ? p
          : {
              ...p,
              layers: p.layers.map((l) =>
                l.id === layerId
                  ? { ...l, kind: 'image' as const, src, fit: l.smartRole === 'flyer-qr-slot' ? ('contain' as const) : ('cover' as const) }
                  : l,
              ),
            },
      ),
    }));
  };

  const handleQuickFillCollageGap = (nextGap: number) => {
    const baseGap = doc.quickFill?.defaultGap ?? 18;
    const delta = (nextGap - baseGap) * 0.5;
    if (collageBaseRectsRef.current.size === 0) {
      for (const l of activePage.layers) {
        if (l.smartRole?.startsWith('collage-slot-') || l.smartRole?.startsWith('collage-frame-')) {
          collageBaseRectsRef.current.set(l.id, { x: l.x, y: l.y, w: l.w, h: l.h });
        }
      }
    }
    commitDocChange((prev) => ({
      ...prev,
      pages: prev.pages.map((p) => {
        if (p.id !== activePage.id) return p;
        return {
          ...p,
          layers: p.layers.map((l) => {
            const orig = collageBaseRectsRef.current.get(l.id);
            if (!orig) return l;
            const nextW = Math.max(40, Math.round(orig.w - delta * 2));
            const nextH = Math.max(40, Math.round(orig.h - delta * 2));
            return {
              ...l,
              x: Math.round(orig.x + (orig.w - nextW) / 2),
              y: Math.round(orig.y + (orig.h - nextH) / 2),
              w: nextW,
              h: nextH,
            };
          }),
        };
      }),
    }));
  };

  const handleApplyBuiltInTemplate = (tpl: StarterTemplate) => {
    const nextDoc = createDocumentFromTemplate(tpl);
    commitDocChange(() => nextDoc);
    setProjectName(tpl.name);
    setSelectedIds([]);
  };

  // ---- Elements & Text ----

  const handleAddElement = (item: ElementCatalogItem) => {
    const id = createId('shape');
    const w = Math.min(item.defaultW, Math.round(activePage.width * 0.72));
    const h = Math.min(item.defaultH, Math.round(activePage.height * 0.72));
    const newLayer: CanvasLayer = {
      id,
      kind: 'shape',
      shapeType: item.shapeType,
      name: item.label,
      x: Math.round((activePage.width - w) / 2),
      y: Math.round((activePage.height - h) / 2),
      w,
      h,
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      fill: item.fill,
      stroke: item.stroke ?? 'transparent',
      strokeWidth: item.strokeWidth ?? 0,
      radius: item.radius ?? 0,
    };
    updateActivePage((p) => ({ ...p, layers: [...p.layers, newLayer] }));
    setSelectedIds([id]);
  };

  const handleAddTextPreset = (variant: 'heading' | 'subheading' | 'body') => {
    const id = createId('txt');
    const isDarkBg =
      activePage.background.mode !== 'transparent' &&
      /^#[0-3]/i.test(activePage.background.colorA);
    const color = isDarkBg ? '#ffffff' : '#0f172a';
    const spec =
      variant === 'heading'
        ? { text: 'Add a heading', size: 84, weight: 800, w: 680, h: 120, name: 'Heading' }
        : variant === 'subheading'
          ? { text: 'Add a subheading', size: 46, weight: 700, w: 560, h: 74, name: 'Subheading' }
          : {
              text: 'Add a little bit of body text to highlight your story.',
              size: 28,
              weight: 500,
              w: 540,
              h: 96,
              name: 'Body Text',
            };

    const newLayer: CanvasLayer = {
      id,
      kind: 'text',
      name: spec.name,
      x: Math.round((activePage.width - spec.w) / 2),
      y: Math.round((activePage.height - spec.h) / 2),
      w: Math.min(spec.w, activePage.width - 80),
      h: spec.h,
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      text: spec.text,
      fontFamily: FONT_OPTIONS[0].family,
      fontSize: spec.size,
      fontWeight: spec.weight,
      fontStyle: 'normal',
      textDecoration: 'none',
      textAlign: 'left',
      lineHeight: 1.18,
      letterSpacing: variant === 'heading' ? -1.8 : 0,
      color,
    };
    updateActivePage((p) => ({ ...p, layers: [...p.layers, newLayer] }));
    setSelectedIds([id]);
  };

  const handleAddFontPairing = (preset: FontPairingPreset) => {
    const created = preset.buildLayers(activePage.width, activePage.height);
    updateActivePage((p) => ({ ...p, layers: [...p.layers, ...created] }));
    setSelectedIds(created.map((l) => l.id));
  };

  const handleAddStyledTextPreset = (preset: TextPreset) => {
    const pageW = activePage.width;
    const pageH = activePage.height;
    const scale = Math.max(0.75, Math.min(1.6, pageW / 1080));
    const totalHeight = preset.lines.reduce((acc, l) => acc + Math.round(l.fontSize * scale * 1.28), 0);
    let cursorY = Math.round((pageH - totalHeight) / 2);
    const groupId = preset.lines.length > 1 ? createId('grp') : null;

    const created: CanvasLayer[] = preset.lines.map((line, idx) => {
      const fontSize = Math.round(line.fontSize * scale);
      const layerH = Math.max(44, Math.round(fontSize * 1.32));
      const layerW = Math.min(Math.round(pageW * 0.84), Math.max(280, Math.round(line.text.length * fontSize * 0.72 + 64)));
      const layer: CanvasLayer = {
        id: createId('txt'),
        kind: 'text',
        name: `${preset.name} ${idx + 1}`,
        x: Math.round((pageW - layerW) / 2),
        y: cursorY,
        w: layerW,
        h: layerH,
        rotation: line.rotation ?? 0,
        opacity: 1,
        visible: true,
        locked: false,
        groupId,
        text: line.uppercase ? line.text.toUpperCase() : line.text,
        fontFamily: line.fontFamily,
        fontSize,
        fontWeight: line.fontWeight,
        fontStyle: line.italic ? 'italic' : 'normal',
        textDecoration: 'none',
        textAlign: 'center',
        lineHeight: 1.12,
        letterSpacing: line.letterSpacing ?? 0,
        color: line.color,
        textOutlineColor: line.strokeColor,
        textOutlineWidth: line.strokeWidth ?? 0,
        textBgEnabled: Boolean(line.backgroundColor),
        textBgColor: line.backgroundColor,
        textBgRadius: line.borderRadius ?? 8,
        textBgPaddingX: line.paddingX ?? 12,
        textBgPaddingY: line.paddingY ?? 4,
        shadow: line.shadowColor
          ? {
              enabled: true,
              color: line.shadowColor,
              blur: line.shadowBlur ?? (preset.effect === 'neon' ? 18 : 2),
              offsetX: line.shadowOffsetX ?? 0,
              offsetY: line.shadowOffsetY ?? 0,
            }
          : undefined,
      };
      cursorY += layerH + Math.round(4 * scale);
      return layer;
    });

    updateActivePage((p) => ({ ...p, layers: [...p.layers, ...created] }));
    setSelectedIds(created.map((l) => l.id));
  };

  // ---- Uploads & Image / Video Replace ----

  const buildLayerFromAsset = useCallback(
    (asset: UploadedAsset, dropPoint?: { x: number; y: number }): CanvasLayer => {
      const page =
        docRef.current.pages.find((p) => p.id === docRef.current.activePageId) ??
        docRef.current.pages[0];
      const pageW = page?.width ?? 1080;
      const pageH = page?.height ?? 1080;
      const isVideo =
        asset.mediaType === 'video' || asset.mimeType.startsWith('video/');
      const maxDim = Math.round(Math.min(pageW, pageH) * (isVideo ? 0.64 : 0.48));
      const ratio = asset.width > 0 && asset.height > 0 ? asset.width / asset.height : 16 / 9;
      const w = Math.max(120, ratio >= 1 ? maxDim : Math.round(maxDim * ratio));
      const h = Math.max(90, ratio >= 1 ? Math.round(maxDim / ratio) : maxDim);
      const x = dropPoint
        ? Math.round(Math.max(0, Math.min(pageW - w, dropPoint.x - w / 2)))
        : Math.round((pageW - w) / 2);
      const y = dropPoint
        ? Math.round(Math.max(0, Math.min(pageH - h, dropPoint.y - h / 2)))
        : Math.round((pageH - h) / 2);

      if (isVideo) {
        return {
          id: createId('vid'),
          kind: 'video',
          name: asset.name.replace(/\.[^.]+$/, '') || 'Video Clip',
          x,
          y,
          w,
          h,
          rotation: 0,
          opacity: 1,
          visible: true,
          locked: false,
          src: asset.dataUrl,
          assetId: asset.id,
          fit: 'cover',
          radius: 12,
          flipH: false,
          flipV: false,
          filters: { ...DEFAULT_FILTERS },
          muted: false,
          loop: true,
          poster: asset.posterDataUrl,
          durationSec: asset.durationSec,
        };
      }

      return {
        id: createId('img'),
        kind: 'image',
        name: asset.name.replace(/\.[^.]+$/, ''),
        x,
        y,
        w: Math.max(60, w),
        h: Math.max(60, h),
        rotation: 0,
        opacity: 1,
        visible: true,
        locked: false,
        src: asset.dataUrl,
        assetId: asset.id,
        fit: 'cover',
        radius: 12,
        flipH: false,
        flipV: false,
        filters: { ...DEFAULT_FILTERS },
      };
    },
    [],
  );

  const handleUploadFiles = async (files: FileList | File[], kind: 'upload' | 'logo') => {
    const list = Array.from(files).filter(
      (f) => f.type.startsWith('image/') || f.name.endsWith('.svg') || isVideoFile(f),
    );
    if (list.length === 0) return;
    const ingested: UploadedAsset[] = [];
    for (const file of list) {
      const asset = isVideoFile(file)
        ? await ingestVideoFile(file, kind)
        : await ingestImageFile(file, kind);
      ingested.push(asset);
    }
    setUploads((prev) => [...ingested, ...prev]);
  };

  const handleInsertAsset = useCallback(
    (asset: UploadedAsset, dropPoint?: { x: number; y: number }) => {
      const newLayer = buildLayerFromAsset(asset, dropPoint);
      updateActivePage((p) => ({ ...p, layers: [...p.layers, newLayer] }));
      setSelectedIds([newLayer.id]);
    },
    [buildLayerFromAsset, updateActivePage],
  );

  const handleDropStageFiles = useCallback(
    async (files: FileList | File[], dropPoint?: { x: number; y: number }) => {
      const list = Array.from(files).filter(
        (f) => f.type.startsWith('image/') || f.name.endsWith('.svg') || isVideoFile(f),
      );
      if (list.length === 0) return;
      const ingested: UploadedAsset[] = [];
      const createdLayers: CanvasLayer[] = [];
      for (const file of list) {
        const asset = isVideoFile(file)
          ? await ingestVideoFile(file, 'upload')
          : await ingestImageFile(file, 'upload');
        ingested.push(asset);
        createdLayers.push(buildLayerFromAsset(asset, dropPoint));
      }
      setUploads((prev) => [...ingested, ...prev]);
      updateActivePage((p) => ({ ...p, layers: [...p.layers, ...createdLayers] }));
      const last = createdLayers[createdLayers.length - 1];
      if (last) {
        setSelectedIds([last.id]);
        showToast(
          last.kind === 'video'
            ? `Added video "${last.name}" to Design.`
            : `Added "${last.name}" to Design.`,
        );
      }
    },
    [buildLayerFromAsset, updateActivePage, showToast],
  );

  const handleDropUploadAsset = useCallback(
    (assetId: string, dropPoint?: { x: number; y: number }) => {
      const asset = uploads.find((u) => u.id === assetId);
      if (!asset) return;
      handleInsertAsset(asset, dropPoint);
    },
    [uploads, handleInsertAsset],
  );

  const handleInsertStockPhoto = useCallback(
    async (
      photo: StockPhoto,
      dropPoint?: { x: number; y: number },
      fromDragDrop = false,
    ) => {
      const { dataUrl, width, height } = await fetchStockPhotoAsDataUrl(photo);
      const id = createId('img');
      const page =
        docRef.current.pages.find((p) => p.id === docRef.current.activePageId) ??
        docRef.current.pages[0];
      const pageW = page?.width ?? 1080;
      const pageH = page?.height ?? 1080;
      const maxDim = Math.round(Math.min(pageW, pageH) * 0.54);
      const ratio = width > 0 && height > 0 ? width / height : 1;
      const w = Math.max(80, ratio >= 1 ? maxDim : Math.round(maxDim * ratio));
      const h = Math.max(80, ratio >= 1 ? Math.round(maxDim / ratio) : maxDim);
      const x = dropPoint
        ? Math.round(Math.max(0, Math.min(pageW - w, dropPoint.x - w / 2)))
        : Math.round((pageW - w) / 2);
      const y = dropPoint
        ? Math.round(Math.max(0, Math.min(pageH - h, dropPoint.y - h / 2)))
        : Math.round((pageH - h) / 2);

      const newLayer: CanvasLayer = {
        id,
        kind: 'image',
        name: photo.title.slice(0, 40) || 'Stock Photo',
        x,
        y,
        w,
        h,
        rotation: 0,
        opacity: 1,
        visible: true,
        locked: false,
        src: dataUrl,
        fit: 'cover',
        radius: 12,
        flipH: false,
        flipV: false,
        filters: { ...DEFAULT_FILTERS },
      };

      updateActivePage((p) => ({ ...p, layers: [...p.layers, newLayer] }));
      setSelectedIds([id]);
      if (fromDragDrop) {
        notifyStockPhotoInserted(photo);
      }
      showToast(`Added "${photo.title}" to active page.`);
    },
    [updateActivePage, showToast],
  );

  const handleReplaceSelectedImage = async (file: File) => {
    if (selectedIds.length !== 1) return;
    const asset = await ingestImageFile(file, 'upload');
    setUploads((prev) => [asset, ...prev]);
    updateActivePage((p) => ({
      ...p,
      layers: p.layers.map((l) =>
        l.id === selectedIds[0] && l.kind === 'image'
          ? { ...l, src: asset.dataUrl, assetId: asset.id, name: asset.name.replace(/\.[^.]+$/, '') }
          : l,
      ),
    }));
  };

  // ---- Smart Trend Templates Engine (1-Click Cached AI Layouts) ----

  const applyBuiltSmartTrendPage = useCallback(
    (
      templateId: SmartTrendTemplateId,
      analysis: SmartPhotoAnalysis,
      params: SmartTrendParams,
      recordHistory = true,
    ) => {
      const activeId = docRef.current.activePageId;
      const builtPage = buildSmartTrendPage(templateId, analysis, params, activeId);
      const nextDoc: CanvasDocument = {
        ...docRef.current,
        templateId,
        templateCategory: getSmartTrendMeta(templateId).category,
        templateMediaType: 'static',
        pages: docRef.current.pages.map((p) => (p.id === activeId ? builtPage : p)),
      };
      if (recordHistory) {
        commitDocChange(() => nextDoc);
      } else {
        setDoc(nextDoc);
      }
      setSelectedIds([]);
      setActiveSmartTrendId(templateId);
      setSmartTrendInspectorOpen(true);
    },
    [commitDocChange, setDoc],
  );

  const runSmartTrendWithSource = useCallback(
    async (
      templateId: SmartTrendTemplateId,
      source: string,
      imageId: string,
      aspectOverride?: SmartTrendAspect,
    ) => {
      try {
        const analysis = await analyzePhotoForSmartTrends(source, {
          imageId,
          onProgress: (p) => {
            setSmartTrendProgress(p.stage === 'done' ? null : p);
          },
        });
        setSmartTrendProgress(null);
        setSmartTrendAnalysis(analysis);

        const targetAspect = aspectOverride ?? smartTrendParams.aspect ?? '4:5';
        let autoHeadlineColor: string | undefined;
        if (templateId === 'smart-trend-text-behind') {
          const regionY = Math.max(0.08, Math.min(0.45, analysis.subjectBounds.normTopY + 0.04));
          autoHeadlineColor = await sampleRegionContrastColor(
            analysis.sourceDataUrl,
            { x: 0.12, y: regionY, w: 0.76, h: 0.24 },
            analysis.palette.darkText,
            analysis.palette.lightText,
          );
        }

        const nextParams = createDefaultSmartTrendParams(
          templateId,
          analysis.palette,
          targetAspect,
          autoHeadlineColor,
        );
        setSmartTrendParams(nextParams);
        applyBuiltSmartTrendPage(templateId, analysis, nextParams, true);
        const meta = getSmartTrendMeta(templateId);
        showToast(`Applied "${meta.name}" (${targetAspect}) — right inspector ready.`);
      } catch {
        setSmartTrendProgress(null);
        showToast('Could not analyze photo for Smart Trend template.');
      }
    },
    [smartTrendParams.aspect, applyBuiltSmartTrendPage, showToast],
  );

  const handleApplySmartTrendTemplate = useCallback(
    async (templateId: SmartTrendTemplateId, photoOverride?: File | UploadedAsset) => {
      // 1. Explicit File dropped or selected
      if (photoOverride && photoOverride instanceof File) {
        const asset = await ingestImageFile(photoOverride, 'upload');
        setUploads((prev) => [asset, ...prev]);
        await runSmartTrendWithSource(templateId, asset.dataUrl, asset.id);
        return;
      }

      // 2. Explicit UploadedAsset selected
      if (photoOverride && 'dataUrl' in photoOverride) {
        await runSmartTrendWithSource(templateId, photoOverride.dataUrl, photoOverride.id);
        return;
      }

      // 3. Cached analysis already exists -> instant 0ms template switch (never re-runs BG removal!)
      if (smartTrendAnalysis) {
        let autoHeadlineColor: string | undefined;
        if (templateId === 'smart-trend-text-behind') {
          const regionY = Math.max(
            0.08,
            Math.min(0.45, smartTrendAnalysis.subjectBounds.normTopY + 0.04),
          );
          autoHeadlineColor = await sampleRegionContrastColor(
            smartTrendAnalysis.sourceDataUrl,
            { x: 0.12, y: regionY, w: 0.76, h: 0.24 },
            smartTrendAnalysis.palette.darkText,
            smartTrendAnalysis.palette.lightText,
          );
        }
        const nextParams = createDefaultSmartTrendParams(
          templateId,
          smartTrendAnalysis.palette,
          smartTrendParams.aspect,
          autoHeadlineColor,
        );
        setSmartTrendParams(nextParams);
        applyBuiltSmartTrendPage(templateId, smartTrendAnalysis, nextParams, true);
        showToast(`Switched to "${getSmartTrendMeta(templateId).name}" (cached cutout).`);
        return;
      }

      // 4. Use latest uploaded image if available, else generate instant editorial sample portrait
      const latestImage = uploads.find(
        (u) => u.mediaType !== 'video' && !u.mimeType.startsWith('video/'),
      );
      if (latestImage) {
        await runSmartTrendWithSource(templateId, latestImage.dataUrl, latestImage.id);
        return;
      }

      const sampleUrl = createSampleEditorialPortraitDataUrl();
      if (sampleUrl) {
        await runSmartTrendWithSource(templateId, sampleUrl, 'sample-editorial-portrait');
      }
    },
    [
      smartTrendAnalysis,
      smartTrendParams.aspect,
      uploads,
      runSmartTrendWithSource,
      applyBuiltSmartTrendPage,
      showToast,
    ],
  );

  const handleDropSmartTrendPhoto = useCallback(
    async (file: File) => {
      const targetTemplate: SmartTrendTemplateId =
        activeSmartTrendId ?? 'smart-trend-text-behind';
      await handleApplySmartTrendTemplate(targetTemplate, file);
    },
    [activeSmartTrendId, handleApplySmartTrendTemplate],
  );

  const handleSelectSmartTrendUpload = useCallback(
    async (asset: UploadedAsset) => {
      const targetTemplate: SmartTrendTemplateId =
        activeSmartTrendId ?? 'smart-trend-text-behind';
      await handleApplySmartTrendTemplate(targetTemplate, asset);
    },
    [activeSmartTrendId, handleApplySmartTrendTemplate],
  );

  const handleUpdateSmartTrendParams = useCallback(
    (patch: Partial<SmartTrendParams>) => {
      setSmartTrendParams((prev) => {
        const next = { ...prev, ...patch };
        if (activeSmartTrendId && smartTrendAnalysis) {
          applyBuiltSmartTrendPage(activeSmartTrendId, smartTrendAnalysis, next, false);
        }
        return next;
      });
    },
    [activeSmartTrendId, smartTrendAnalysis, applyBuiltSmartTrendPage],
  );

  const handleSelectSmartTrendAspect = useCallback(
    (aspect: SmartTrendAspect) => {
      handleUpdateSmartTrendParams({ aspect });
    },
    [handleUpdateSmartTrendParams],
  );

  const handleAutoContrastHeadline = useCallback(async () => {
    if (!smartTrendAnalysis || !activeSmartTrendId) return;
    let nextColor: string;
    if (activeSmartTrendId === 'smart-trend-text-behind') {
      const regionY = Math.max(
        0.08,
        Math.min(0.45, smartTrendAnalysis.subjectBounds.normTopY + 0.04),
      );
      nextColor = await sampleRegionContrastColor(
        smartTrendAnalysis.sourceDataUrl,
        { x: 0.12, y: regionY, w: 0.76, h: 0.24 },
        smartTrendAnalysis.palette.darkText,
        smartTrendAnalysis.palette.lightText,
      );
    } else {
      nextColor = getContrastTextColor(
        smartTrendParams.bgColor,
        smartTrendAnalysis.palette.darkText,
        smartTrendAnalysis.palette.lightText,
      );
    }
    handleUpdateSmartTrendParams({ headlineColor: nextColor });
    showToast(`Headline auto-contrast set to ${nextColor}.`);
  }, [
    smartTrendAnalysis,
    activeSmartTrendId,
    smartTrendParams.bgColor,
    handleUpdateSmartTrendParams,
    showToast,
  ]);

  const handleExportSmartTrendR2Json = useCallback(() => {
    const bundle = buildR2SmartTrendExportBundle(smartTrendAnalysis ?? undefined);
    const blob = new Blob([JSON.stringify(bundle, null, 2)], {
      type: 'application/json',
    });
    triggerBlobDownload(blob, 'smart-trends-r2-templates.json');
    showToast('Exported all 8 Smart Trend templates (R2 schemaVersion 2 JSON).');
  }, [smartTrendAnalysis, showToast]);


  const handleReplaceSelectedVideo = async (file: File) => {
    if (selectedIds.length !== 1) return;
    const asset = await ingestVideoFile(file, 'upload');
    setUploads((prev) => [asset, ...prev]);
    updateActivePage((p) => ({
      ...p,
      layers: p.layers.map((l) =>
        l.id === selectedIds[0] && l.kind === 'video'
          ? {
              ...l,
              src: asset.dataUrl,
              assetId: asset.id,
              poster: asset.posterDataUrl,
              durationSec: asset.durationSec,
              name: asset.name.replace(/\.[^.]+$/, '') || 'Video Clip',
            }
          : l,
      ),
    }));
  };

  const handleDeleteAsset = async (id: string) => {
    await deleteCanvasAsset(id);
    setUploads((prev) => prev.filter((a) => a.id !== id));
  };

  // ---- Selection & Layer Operations ----

  const handleUpdateLayer = useCallback(
    (layerId: string, patch: Partial<CanvasLayer>) => {
      updateActivePage((p) => ({
        ...p,
        layers: p.layers.map((l) => (l.id === layerId ? { ...l, ...patch } : l)),
      }));
    },
    [updateActivePage],
  );

  const handleUpdateSelected = (patch: Partial<CanvasLayer>) => {
    if (selectedIds.length === 0) return;
    updateActivePage((p) => ({
      ...p,
      layers: p.layers.map((l) => (selectedIds.includes(l.id) ? { ...l, ...patch } : l)),
    }));
  };

  const handleAlign = (edge: AlignEdge) => {
    if (selectedLayers.length === 0) return;
    const minX = Math.min(...selectedLayers.map((l) => l.x));
    const maxX = Math.max(...selectedLayers.map((l) => l.x + l.w));
    const minY = Math.min(...selectedLayers.map((l) => l.y));
    const maxY = Math.max(...selectedLayers.map((l) => l.y + l.h));
    const useArtboard = selectedLayers.length === 1;

    updateActivePage((p) => ({
      ...p,
      layers: p.layers.map((l) => {
        if (!selectedIds.includes(l.id) || l.locked) return l;
        if (edge === 'left') return { ...l, x: useArtboard ? 0 : minX };
        if (edge === 'right')
          return { ...l, x: Math.round((useArtboard ? p.width : maxX) - l.w) };
        if (edge === 'centerX')
          return {
            ...l,
            x: Math.round(
              (useArtboard ? p.width / 2 : (minX + maxX) / 2) - l.w / 2,
            ),
          };
        if (edge === 'top') return { ...l, y: useArtboard ? 0 : minY };
        if (edge === 'bottom')
          return { ...l, y: Math.round((useArtboard ? p.height : maxY) - l.h) };
        return {
          ...l,
          y: Math.round(
            (useArtboard ? p.height / 2 : (minY + maxY) / 2) - l.h / 2,
          ),
        };
      }),
    }));
  };

  const handleReorderLayer = (layerId: string, dir: 'up' | 'down') => {
    updateActivePage((p) => {
      const idx = p.layers.findIndex((l) => l.id === layerId);
      if (idx === -1) return p;
      const target = dir === 'up' ? idx + 1 : idx - 1;
      if (target < 0 || target >= p.layers.length) return p;
      const next = [...p.layers];
      const [moved] = next.splice(idx, 1);
      next.splice(target, 0, moved);
      return { ...p, layers: next };
    });
  };

  const handleReorderSelected = (dir: 'up' | 'down') => {
    if (selectedIds.length === 0) return;
    handleReorderLayer(selectedIds[selectedIds.length - 1], dir);
  };

  const handleDuplicateSelected = useCallback(() => {
    if (selectedIds.length === 0) return;
    const toCopy = activePage.layers.filter((l) => selectedIds.includes(l.id));
    if (toCopy.length === 0) return;
    const groupMap = new Map<string, string>();
    const clones = toCopy.map((l) => {
      let nextGroup = l.groupId ?? null;
      if (nextGroup) {
        if (!groupMap.has(nextGroup)) groupMap.set(nextGroup, createId('grp'));
        nextGroup = groupMap.get(nextGroup)!;
      }
      return {
        ...structuredClone(l),
        id: createId(l.kind),
        name: `${l.name} Copy`,
        x: l.x + 28,
        y: l.y + 28,
        locked: false,
        groupId: nextGroup,
      };
    });
    updateActivePage((p) => ({ ...p, layers: [...p.layers, ...clones] }));
    setSelectedIds(clones.map((c) => c.id));
  }, [activePage.layers, selectedIds, updateActivePage]);

  const handleDeleteSelected = useCallback(() => {
    if (selectedIds.length === 0) return;
    updateActivePage((p) => ({
      ...p,
      layers: p.layers.filter((l) => !selectedIds.includes(l.id)),
    }));
    setSelectedIds([]);
  }, [selectedIds, updateActivePage]);

  const handleGroupSelected = useCallback(() => {
    if (selectedIds.length < 2) return;
    const grpId = createId('grp');
    updateActivePage((p) => ({
      ...p,
      layers: p.layers.map((l) =>
        selectedIds.includes(l.id) ? { ...l, groupId: grpId } : l,
      ),
    }));
  }, [selectedIds, updateActivePage]);

  const handleUngroupSelected = useCallback(() => {
    if (selectedIds.length === 0) return;
    updateActivePage((p) => ({
      ...p,
      layers: p.layers.map((l) =>
        selectedIds.includes(l.id) ? { ...l, groupId: null } : l,
      ),
    }));
  }, [selectedIds, updateActivePage]);

  const handleToggleLockSelected = () => {
    const anyLocked = selectedLayers.some((l) => l.locked);
    handleUpdateSelected({ locked: !anyLocked });
  };

  // ---- Page Operations ----

  const handleAddPage = () => {
    const newPage: CanvasPageData = {
      id: createId('page'),
      name: `Page ${doc.pages.length + 1}`,
      width: activePage.width,
      height: activePage.height,
      background: structuredClone(activePage.background),
      layers: [],
    };
    commitDocChange((prev) => ({
      ...prev,
      activePageId: newPage.id,
      pages: [...prev.pages, newPage],
    }));
    setSelectedIds([]);
  };

  const handleDuplicatePage = (pageId: string) => {
    const src = doc.pages.find((p) => p.id === pageId);
    if (!src) return;
    const cloned: CanvasPageData = {
      ...structuredClone(src),
      id: createId('page'),
      name: `${src.name} Copy`,
      layers: src.layers.map((l) => ({ ...structuredClone(l), id: createId(l.kind) })),
    };
    const idx = doc.pages.findIndex((p) => p.id === pageId);
    commitDocChange((prev) => {
      const nextPages = [...prev.pages];
      nextPages.splice(idx + 1, 0, cloned);
      return { ...prev, activePageId: cloned.id, pages: nextPages };
    });
    setSelectedIds([]);
  };

  const handleMovePage = (pageId: string, dir: -1 | 1) => {
    const idx = doc.pages.findIndex((p) => p.id === pageId);
    const target = idx + dir;
    if (idx === -1 || target < 0 || target >= doc.pages.length) return;
    commitDocChange((prev) => {
      const nextPages = [...prev.pages];
      const [moved] = nextPages.splice(idx, 1);
      nextPages.splice(target, 0, moved);
      return { ...prev, pages: nextPages };
    });
  };

  const handleDeletePage = (pageId: string) => {
    if (doc.pages.length <= 1) return;
    commitDocChange((prev) => {
      const remaining = prev.pages.filter((p) => p.id !== pageId);
      const nextActive =
        prev.activePageId === pageId ? remaining[0].id : prev.activePageId;
      return { ...prev, activePageId: nextActive, pages: remaining };
    });
    setSelectedIds([]);
  };

  const handleSelectPage = (pageId: string) => {
    setDoc((prev) => ({ ...prev, activePageId: pageId }));
    setSelectedIds([]);
  };

  const handleApplyPageSize = (width: number, height: number, scaleLayers: boolean) => {
    const nextW = Math.max(120, Math.min(4096, Math.round(width || 1080)));
    const nextH = Math.max(120, Math.min(4096, Math.round(height || 1080)));
    updateActivePage((p) => {
      if (!scaleLayers || p.layers.length === 0) {
        return { ...p, width: nextW, height: nextH };
      }
      const scale = Math.min(nextW / p.width, nextH / p.height);
      const offsetX = (nextW - p.width * scale) / 2;
      const offsetY = (nextH - p.height * scale) / 2;
      return {
        ...p,
        width: nextW,
        height: nextH,
        layers: p.layers.map((l) => ({
          ...l,
          x: Math.round(l.x * scale + offsetX),
          y: Math.round(l.y * scale + offsetY),
          w: Math.max(20, Math.round(l.w * scale)),
          h: Math.max(20, Math.round(l.h * scale)),
          fontSize: l.fontSize ? Math.max(10, Math.round(l.fontSize * scale)) : l.fontSize,
        })),
      };
    });
    setResizeMenuOpen(false);
    showToast(`Resized design to ${nextW}×${nextH}px`);
  };

  const handleUpdateBackground = (patch: Partial<PageBackground>) => {
    updateActivePage((p) => ({
      ...p,
      background: { ...p.background, ...patch },
    }));
  };

  // ---- Quick Export from Share Dropdown ----

  const handleQuickExport = async (fmt: ExportFormat) => {
    setShareMenuOpen(false);
    const slug =
      (projectName.trim() || 'gleedwave-design')
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, '-')
        .replace(/^-|-$/g, '') || 'gleedwave-design';

    if (fmt === 'json') {
      const blob = new Blob([JSON.stringify(doc, null, 2)], {
        type: 'application/json;charset=utf-8',
      });
      triggerBlobDownload(blob, `${slug}.design.json`);
      showToast(`Exported ${slug}.design.json`);
      return;
    }

    if (fmt === 'pdf') {
      const blob = await renderPagesToPdfBlob(doc.pages, 2);
      triggerBlobDownload(blob, `${slug}.pdf`);
      showToast(`Exported ${doc.pages.length}-page PDF`);
      return;
    }

    const { blob, ext } = await renderPageToBlob(activePage, {
      format: fmt,
      scale: 2,
      quality: 0.92,
      transparentBg: false,
    });
    triggerBlobDownload(blob, `${slug}.${ext}`);
    showToast(`Exported ${slug}.${ext}`);
  };

  // ---- Brand Kit Actions (Synced with Shared Brand Kit) ----

  const handleInsertBrandLogo = (dataUrl: string, label: string, opacity = 1) => {
    const id = createId('img');
    const w = Math.round(Math.min(340, activePage.width * 0.28));
    const h = Math.round(w * 0.42);
    const logoLayer: CanvasLayer = {
      id,
      kind: 'image',
      name: label,
      x: Math.round((activePage.width - w) / 2),
      y: Math.round(activePage.height * 0.08),
      w,
      h,
      rotation: 0,
      opacity,
      visible: true,
      locked: false,
      src: dataUrl,
      fit: 'contain',
      radius: 0,
      flipH: false,
      flipV: false,
      filters: { ...DEFAULT_FILTERS },
    };
    updateActivePage((p) => ({ ...p, layers: [...p.layers, logoLayer] }));
    setSelectedIds([id]);
    showToast(`Inserted ${label} onto artboard.`);
  };

  const handleApplyBrandColor = (hex: string) => {
    if (selectedIds.length === 0) {
      handleUpdateBackground({ mode: 'solid', colorA: hex });
      showToast(`Applied ${hex} to page background.`);
      return;
    }
    updateActivePage((p) => ({
      ...p,
      layers: p.layers.map((l) => {
        if (!selectedIds.includes(l.id)) return l;
        if (l.kind === 'text') return { ...l, color: hex };
        if (l.kind === 'shape') return { ...l, fill: hex, fillEnd: undefined };
        return l;
      }),
    }));
    showToast(`Applied ${hex} to selected layer(s).`);
  };

  const handleApplyBrandFont = (fontStack: string, role: 'heading' | 'body' | 'mono') => {
    const targetTextIds =
      selectedIds.length > 0
        ? selectedIds
        : activePage.layers.filter((l) => l.kind === 'text').map((l) => l.id);
    if (targetTextIds.length === 0) {
      handleAddTextPreset(role === 'heading' ? 'heading' : 'body');
      return;
    }
    updateActivePage((p) => ({
      ...p,
      layers: p.layers.map((l) =>
        l.kind === 'text' && targetTextIds.includes(l.id)
          ? { ...l, fontFamily: fontStack }
          : l,
      ),
    }));
    showToast(`Applied Brand ${role} font.`);
  };

  const handleApplyBrandTypography = (
    scope: 'selected' | 'all',
    headingFont: string,
    bodyFont: string,
    kitName: string,
  ) => {
    updateActivePage((p) => ({
      ...p,
      layers: p.layers.map((l) => {
        if (l.kind !== 'text') return l;
        if (scope === 'selected' && !selectedIds.includes(l.id)) return l;
        const isHeading = (l.fontSize ?? 32) >= 42 || (l.fontWeight ?? 400) >= 700;
        return {
          ...l,
          fontFamily: isHeading ? headingFont : bodyFont,
        };
      }),
    }));
    showToast(`Applied "${kitName}" typography.`);
  };

  const handleAddBrandText = (
    role: 'heading' | 'body',
    fontStack: string,
    colorHex: string,
    kitName: string,
  ) => {
    const id = createId('txt');
    const isHeading = role === 'heading';
    const w = Math.min(isHeading ? 680 : 540, activePage.width - 80);
    const h = isHeading ? 116 : 92;
    const newLayer: CanvasLayer = {
      id,
      kind: 'text',
      name: isHeading ? `${kitName} Heading` : `${kitName} Body`,
      x: Math.round((activePage.width - w) / 2),
      y: Math.round((activePage.height - h) / 2),
      w,
      h,
      rotation: 0,
      opacity: 1,
      visible: true,
      locked: false,
      text: isHeading ? kitName : 'Crafted with Gleedwave Studio.',
      fontFamily: fontStack,
      fontSize: isHeading ? 76 : 30,
      fontWeight: isHeading ? 800 : 500,
      fontStyle: 'normal',
      textDecoration: 'none',
      textAlign: 'left',
      lineHeight: 1.18,
      letterSpacing: isHeading ? -1.4 : 0,
      color: colorHex,
    };
    updateActivePage((p) => ({ ...p, layers: [...p.layers, newLayer] }));
    setSelectedIds([id]);
  };

  // ---- Cross-App Handoff (Zero Download/Re-upload) ----

  const handleHandoffToTool = async (target: 'photo' | 'cut') => {
    setShareMenuOpen(false);
    setHandoffBusy(true);
    try {
      const { blob } = await renderPageToBlob(activePage, {
        format: 'png',
        scale: 1,
        quality: 0.95,
        transparentBg: false,
      });
      const baseName = (projectName.trim() || 'Untitled Design').slice(0, 48);
      const id = await createStudioHandoff({
        sourceTool: 'canvas',
        targetTool: target,
        mode: target === 'photo' ? 'replace' : 'media',
        name: `${baseName}.png`,
        blob,
        width: activePage.width,
        height: activePage.height,
      });
      navigate(`/${target}?handoff=${encodeURIComponent(id)}`);
    } catch {
      showToast(`Unable to hand off page to ${target}.`);
    } finally {
      setHandoffBusy(false);
    }
  };

  const handleSaveCanvasToDrive = async () => {
    setShareMenuOpen(false);
    setHandoffBusy(true);
    try {
      const { blob } = await renderPageToBlob(activePage, {
        format: 'png',
        scale: 2,
        quality: 0.95,
        transparentBg: false,
      });
      const slug =
        (projectName.trim() || 'gleedwave-design')
          .toLowerCase()
          .replace(/[^a-z0-9]+/g, '-') || 'gleedwave-design';
      const res = await saveBlobToGleedwaveDrive(blob, `${slug}.png`);
      showToast(res.message);
    } finally {
      setHandoffBusy(false);
    }
  };

  // ---- Keyboard Shortcuts ----

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditingInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (isEditingInput) return;

      const mod = e.metaKey || e.ctrlKey;
      const key = e.key.toLowerCase();

      if (mod && key === 'z') {
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if (mod && key === 'y') {
        e.preventDefault();
        handleRedo();
        return;
      }
      if (mod && key === 'a') {
        e.preventDefault();
        setSelectedIds(
          activePage.layers.filter((l) => l.visible && !l.locked).map((l) => l.id),
        );
        return;
      }
      if (mod && key === 'c') {
        if (selectedLayers.length > 0) {
          e.preventDefault();
          clipboardRef.current = structuredClone(selectedLayers);
        }
        return;
      }
      if (mod && key === 'v') {
        if (clipboardRef.current.length > 0) {
          e.preventDefault();
          const pasted = clipboardRef.current.map((l) => ({
            ...structuredClone(l),
            id: createId(l.kind),
            x: l.x + 24,
            y: l.y + 24,
            locked: false,
          }));
          clipboardRef.current = pasted;
          updateActivePage((p) => ({ ...p, layers: [...p.layers, ...pasted] }));
          setSelectedIds(pasted.map((l) => l.id));
        }
        return;
      }
      if (mod && key === 'd') {
        if (selectedIds.length > 0) {
          e.preventDefault();
          handleDuplicateSelected();
        }
        return;
      }
      if (mod && key === 'g') {
        e.preventDefault();
        if (e.shiftKey) handleUngroupSelected();
        else handleGroupSelected();
        return;
      }
      if (e.key === 'Delete' || e.key === 'Backspace') {
        if (selectedIds.length > 0) {
          e.preventDefault();
          handleDeleteSelected();
        }
        return;
      }
      if (e.key === 'Escape') {
        if (isFullScreen) {
          e.preventDefault();
          setIsFullScreen(false);
          return;
        }
        setSelectedIds([]);
        setResizeMenuOpen(false);
        setShareMenuOpen(false);
        return;
      }
      if (!mod && !e.altKey && key === 'f') {
        e.preventDefault();
        setIsFullScreen((v) => !v);
        return;
      }

      if (
        selectedIds.length > 0 &&
        (e.key === 'ArrowLeft' ||
          e.key === 'ArrowRight' ||
          e.key === 'ArrowUp' ||
          e.key === 'ArrowDown')
      ) {
        e.preventDefault();
        const step = e.shiftKey ? 10 : 1;
        const dx = e.key === 'ArrowLeft' ? -step : e.key === 'ArrowRight' ? step : 0;
        const dy = e.key === 'ArrowUp' ? -step : e.key === 'ArrowDown' ? step : 0;
        updateActivePage((p) => ({
          ...p,
          layers: p.layers.map((l) =>
            selectedIds.includes(l.id) && !l.locked
              ? { ...l, x: l.x + dx, y: l.y + dy }
              : l,
          ),
        }));
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    activePage.layers,
    selectedIds,
    selectedLayers,
    isFullScreen,
    handleUndo,
    handleRedo,
    handleDuplicateSelected,
    handleDeleteSelected,
    handleGroupSelected,
    handleUngroupSelected,
    updateActivePage,
  ]);

  const handleGoHome = useCallback(() => {
    if (past.length > 0) {
      const ok = window.confirm('You have unsaved design edits. Return to Gleedwave Studio Home?');
      if (!ok) return;
    }
    navigate('/');
  }, [past.length, navigate]);

  const handleZoomPresetChange = useCallback((val: 'fit' | '50' | '100' | '200') => {
    setZoomSelectValue(val);
    setExternalZoomCommand((prev) => ({
      mode: val === 'fit' ? 'fit' : 'manual',
      scale: val === 'fit' ? undefined : Number(val) / 100,
      seq: (prev?.seq ?? 0) + 1,
    }));
  }, []);

  const handleRemoveBackground = useCallback(
    async (layerId: string) => {
      const layer = activePage.layers.find((l) => l.id === layerId && l.kind === 'image');
      if (!layer || !layer.src || bgRemovalBusyLayerId) return;
      const sourceUrl = layer.originalSrc || layer.src;
      setBgRemovalBusyLayerId(layerId);
      setBgRemovalStatus('Preparing…');
      try {
        const res = await fetch(sourceUrl);
        const blob = await res.blob();
        const cutout = await removeBackgroundClientSide(blob, (p) => {
          setBgRemovalStatus(`${Math.round(p.percent)}%`);
        });
        // Single undoable history step swapping src to transparent PNG cutout
        updateActivePage((p) => ({
          ...p,
          layers: p.layers.map((l) =>
            l.id === layerId
              ? {
                  ...l,
                  originalSrc: l.originalSrc || l.src,
                  src: cutout.dataUrl,
                  bgRemoved: true,
                }
              : l,
          ),
        }));
        showToast('Background removed (100% client-side).');
      } catch {
        showToast('Could not remove background on this image.');
      } finally {
        setBgRemovalBusyLayerId(null);
        setBgRemovalStatus(null);
      }
    },
    [activePage.layers, bgRemovalBusyLayerId, updateActivePage, showToast],
  );

  const handleRestoreOriginalImage = useCallback(
    (layerId: string) => {
      const layer = activePage.layers.find((l) => l.id === layerId && l.kind === 'image');
      if (!layer || !layer.originalSrc) return;
      updateActivePage((p) => ({
        ...p,
        layers: p.layers.map((l) =>
          l.id === layerId && l.originalSrc
            ? {
                ...l,
                src: l.originalSrc,
                bgRemoved: false,
              }
            : l,
        ),
      }));
      showToast('Restored original image.');
    },
    [activePage.layers, updateActivePage, showToast],
  );

  const [vectorBooleanBusy, setVectorBooleanBusy] = useState<VectorBooleanOp | null>(null);
  const [outliningLayerId, setOutliningLayerId] = useState<string | null>(null);

  const selectedVectorLayers = useMemo(
    () =>
      selectedLayers.filter(
        (l) =>
          l.kind === 'shape' &&
          !l.locked &&
          !l.circularBadge &&
          !l.interlockingMonogram &&
          !l.editableLetterMark,
      ),
    [selectedLayers],
  );

  const handleRunVectorBoolean = useCallback(
    async (op: VectorBooleanOp) => {
      if (vectorBooleanBusy) return;
      const targets =
        selectedVectorLayers.length > 0
          ? selectedVectorLayers
          : selectedLayers.filter((l) => l.kind === 'shape' && !l.locked);
      if (op !== 'simplify' && targets.length < 2) {
        showToast('Select at least 2 vector shapes to run boolean operations.');
        return;
      }
      if (targets.length === 0) {
        showToast('Select a vector shape to simplify.');
        return;
      }
      setVectorBooleanBusy(op);
      try {
        const { runVectorBooleanOp } = await import('../design/vectorBooleans');
        const res = await runVectorBooleanOp(targets, op);
        if (!res.ok) {
          showToast(res.reason);
          return;
        }
        const consumed = new Set(res.consumedLayerIds);
        updateActivePage((p) => {
          const insertIdx = p.layers.findIndex((l) => consumed.has(l.id));
          const remaining = p.layers.filter((l) => !consumed.has(l.id));
          const pos = insertIdx >= 0 ? Math.min(insertIdx, remaining.length) : remaining.length;
          remaining.splice(pos, 0, res.layer);
          return { ...p, layers: remaining };
        });
        setSelectedIds([res.layer.id]);
        const opVerb: Record<VectorBooleanOp, string> = {
          unite: 'United',
          subtract: 'Subtracted',
          intersect: 'Intersected',
          exclude: 'Excluded',
          simplify: 'Simplified',
        };
        showToast(`${opVerb[op]} ${res.consumedLayerIds.length} vector path${res.consumedLayerIds.length === 1 ? '' : 's'} (undoable).`);
      } catch {
        showToast('Could not complete vector boolean operation.');
      } finally {
        setVectorBooleanBusy(null);
      }
    },
    [vectorBooleanBusy, selectedVectorLayers, selectedLayers, updateActivePage, showToast],
  );

  const handleConvertLayerToOutlines = useCallback(
    async (layerId: string) => {
      if (outliningLayerId) return;
      const target = activePage.layers.find((l) => l.id === layerId);
      if (!target) return;
      setOutliningLayerId(layerId);
      try {
        const { convertLayerTextToOutlines } = await import('../design/textToPath');
        const res = await convertLayerTextToOutlines(target);
        if (!res.ok) {
          showToast(res.reason);
          return;
        }
        updateActivePage((p) => ({
          ...p,
          layers: p.layers.map((l) => (l.id === layerId ? res.layer : l)),
        }));
        setSelectedIds([res.layer.id]);
        showToast(
          res.usedFallbackFont
            ? `Converted to outlines using bundled ${res.resolvedFont} (undoable).`
            : `Converted "${target.name}" to vector outlines (${res.resolvedFont}).`,
        );
      } catch {
        showToast('Could not convert layer to vector outlines.');
      } finally {
        setOutliningLayerId(null);
      }
    },
    [outliningLayerId, activePage.layers, updateActivePage, showToast],
  );

  const handleConvertPageToOutlines = useCallback(async () => {
    const { convertPageTextToOutlines } = await import('../design/textToPath');
    const res = await convertPageTextToOutlines(activePage);
    if (res.convertedCount > 0) {
      updateActivePage(() => res.page);
      setSelectedIds([]);
    }
    let message: string;
    if (res.convertedCount > 0 && res.missingFonts.length === 0) {
      message = `Converted ${res.convertedCount} ${res.convertedCount === 1 ? 'layer' : 'layers'} to font-independent SVG outlines (undoable).`;
    } else if (res.convertedCount > 0 && res.missingFonts.length > 0) {
      message = `Converted ${res.convertedCount} layer(s). Missing local font file for: ${res.missingFonts.join(', ')}.`;
    } else if (res.missingFonts.length > 0) {
      message = `Font file unavailable locally for: ${res.missingFonts.join(', ')}. Switch to a bundled font or upload it in My Fonts.`;
    } else {
      message = 'No editable text or circular seal layers found on this page.';
    }
    showToast(message);
    return {
      convertedCount: res.convertedCount,
      missingFonts: res.missingFonts,
      message,
    };
  }, [activePage, updateActivePage, showToast]);

  const selectedImageLayer = useMemo(() => {
    if (selectedIds.length !== 1) return null;
    const found = activePage.layers.find((l) => l.id === selectedIds[0]);
    return found?.kind === 'image' && found.src ? found : null;
  }, [activePage.layers, selectedIds]);

  const currentPresetLabel =
    CANVAS_SIZE_PRESETS.find(
      (p) => p.width === activePage.width && p.height === activePage.height,
    )?.label ?? 'Custom Size';

  return (
    <div
      id="design-editor-workspace"
      className={`cnv-root ${darkSurround ? 'dark-surround' : ''} ${isFullScreen ? 'cnv-fullscreen' : ''}`}
    >
      {/* Floating Top-Left Pill in Full Screen */}
      {isFullScreen && (
        <div
          id="design-fullscreen-pill"
          className="cnv-fs-pill"
          role="toolbar"
          aria-label="Full screen controls"
        >
          <button
            id="design-exit-fullscreen-btn"
            type="button"
            className="cnv-fs-pill-btn"
            onClick={() => setIsFullScreen(false)}
          >
            <Minimize2 size={12} />
            <span>Exit Full Screen</span>
          </button>
          <Link
            id="design-fs-back-btn"
            to="/design"
            className="cnv-fs-pill-btn"
          >
            <ArrowLeft size={12} />
            <span>Back</span>
          </Link>
          <button
            id="design-fs-home-btn"
            type="button"
            className="cnv-fs-pill-btn"
            onClick={handleGoHome}
          >
            <Home size={12} />
            <span>Home</span>
          </button>
        </div>
      )}

      {/* 1. Slim Dark-Charcoal Obsidian Top Bar (Matching /photo & /cut) */}
      <header className="cnv-topbar cnv-obsidian-topbar" aria-label="Gleedwave Design Header">
        {/* Left: Studio Home + Back to Projects */}
        <div className="cnv-topbar-left">
          <button
            id="design-home-btn"
            type="button"
            className="cnv-obsidian-btn"
            title="Return to Gleedwave Studio Home (/)"
            onClick={handleGoHome}
          >
            <Home size={13} />
            <span>Studio Home</span>
          </button>

          <Link
            id="canvas-back-home-btn"
            to="/design"
            className="cnv-obsidian-btn"
            title="Back to Design Projects (/design)"
          >
            <ArrowLeft size={13} />
            <span>Back to Projects</span>
          </Link>
        </div>

        {/* Center: Inline-editable title, Undo/Redo, Zoom dropdown, Resize */}
        <div
          className="cnv-topbar-center cnv-dropdown-anchor"
          onPointerDown={(e) => e.stopPropagation()}
        >
          <input
            id="project-name-canvas"
            type="text"
            className="cnv-title-input"
            value={projectName}
            onChange={(e) => setProjectName(e.target.value)}
            aria-label="Design name"
            placeholder="Untitled Design"
          />

          <div className="cnv-undo-cluster">
            <button
              id="canvas-undo-btn"
              type="button"
              className="cnv-top-icon-btn"
              disabled={past.length === 0}
              onClick={handleUndo}
              title="Undo (Cmd/Ctrl+Z)"
              aria-label="Undo"
            >
              <Undo2 size={14} />
            </button>
            <button
              id="canvas-redo-btn"
              type="button"
              className="cnv-top-icon-btn"
              disabled={future.length === 0}
              onClick={handleRedo}
              title="Redo (Cmd/Ctrl+Shift+Z)"
              aria-label="Redo"
            >
              <Redo2 size={14} />
            </button>
          </div>

          <select
            id="design-zoom-select"
            aria-label="Canvas Zoom"
            className="cnv-zoom-select"
            value={zoomSelectValue}
            onChange={(e) =>
              handleZoomPresetChange(e.target.value as 'fit' | '50' | '100' | '200')
            }
          >
            <option value="fit">Fit</option>
            <option value="50">50%</option>
            <option value="100">100%</option>
            <option value="200">200%</option>
          </select>

          <button
            id="canvas-resize-dropdown-btn"
            type="button"
            className={`cnv-resize-pill ${resizeMenuOpen ? 'active' : ''}`}
            onClick={() => {
              setShareMenuOpen(false);
              setCustomW(activePage.width);
              setCustomH(activePage.height);
              setResizeMenuOpen((v) => !v);
            }}
            title="Resize design dimensions"
          >
            <span className="cnv-resize-label">{currentPresetLabel}</span>
            <span className="cnv-resize-dim mono">
              {activePage.width}×{activePage.height}
            </span>
            <ChevronDown size={12} />
          </button>

          {saveStatus === 'saving' && (
            <span className="cnv-save-badge">
              <Loader2 size={11} className="spin" /> Saving…
            </span>
          )}
          {saveStatus === 'saved' && (
            <span className="cnv-save-badge saved">
              <Check size={11} /> Saved
            </span>
          )}

          {resizeMenuOpen && (
            <div className="cnv-dropdown-panel resize-dropdown">
              <div className="cnv-dropdown-head">Resize Design</div>

              <div className="cnv-size-custom-row">
                <label>
                  <span>Width</span>
                  <input
                    id="canvas-custom-w-input"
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
                  <span>Height</span>
                  <input
                    id="canvas-custom-h-input"
                    type="number"
                    min={120}
                    max={4096}
                    className="mono"
                    value={customH}
                    onChange={(e) => setCustomH(Number(e.target.value))}
                  />
                </label>
                <button
                  id="canvas-apply-custom-size-btn"
                  type="button"
                  className="cnv-top-btn accent"
                  onClick={() =>
                    handleApplyPageSize(customW, customH, scaleLayersOnResize)
                  }
                >
                  Apply
                </button>
              </div>

              <label className="cnv-pop-check" style={{ padding: '2px 0 4px' }}>
                <input
                  type="checkbox"
                  checked={scaleLayersOnResize}
                  onChange={(e) => setScaleLayersOnResize(e.target.checked)}
                />
                <span>Scale existing layers proportionally</span>
              </label>

              <div className="cnv-dropdown-list">
                {CANVAS_SIZE_PRESETS.filter((p) => FEATURED_SIZE_IDS.has(p.id)).map((p) => {
                  const isCurrent =
                    p.width === activePage.width && p.height === activePage.height;
                  return (
                    <button
                      key={p.id}
                      id={`canvas-size-${p.id}`}
                      type="button"
                      className={`cnv-dropdown-item ${isCurrent ? 'active' : ''}`}
                      onClick={() =>
                        handleApplyPageSize(p.width, p.height, scaleLayersOnResize)
                      }
                    >
                      <span>{p.label}</span>
                      <span className="mono cnv-dropdown-meta">
                        {p.width}×{p.height}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Right: Quick Fill toggle, Engine pill, Surround toggle, Full Screen toggle, Export */}
        <div
          className="cnv-topbar-right"
          onPointerDown={(e) => e.stopPropagation()}
        >
          {doc.quickFill && (
            <button
              id="design-quick-fill-toggle-btn"
              type="button"
              className={`cnv-top-btn ${quickFillOpen && rightPanelOverride !== 'closed' ? 'accent' : ''}`}
              onClick={() => {
                const singleCtx =
                  selectedLayers.length === 1 &&
                  (selectedLayers[0].kind === 'text' || selectedLayers[0].kind === 'shape');
                if (singleCtx && rightPanelOverride === 'auto') {
                  setRightPanelOverride('quickfill');
                  setQuickFillOpen(true);
                } else {
                  setRightPanelOverride('auto');
                  setQuickFillOpen((v) => !v);
                }
              }}
              title="Toggle Quick Fill Inspector"
            >
              <Sparkles size={13} />
              <span>Quick Fill</span>
            </button>
          )}

          <span
            id="design-engine-pill"
            className={`cnv-engine-pill ${webGpuReady ? 'webgpu' : 'wasm'}`}
            title="100% client-side rendering engine"
          >
            <Cpu size={11} />
            <span>{webGpuReady ? 'WebGPU Ready' : 'WASM Mode'}</span>
          </span>

          <button
            id="canvas-theme-toggle-btn"
            type="button"
            className="cnv-top-icon-btn"
            onClick={() => setDarkSurround((v) => !v)}
            title={
              darkSurround
                ? 'Switch to light workspace surround'
                : 'Switch to dark workspace surround'
            }
            aria-label="Toggle dark workspace surround"
          >
            {darkSurround ? <Sun size={14} /> : <Moon size={14} />}
          </button>

          <button
            id="design-fullscreen-toggle-btn"
            type="button"
            className="cnv-top-icon-btn"
            onClick={() => setIsFullScreen((v) => !v)}
            title={isFullScreen ? 'Exit Full Screen (Esc)' : 'Full Screen (F)'}
            aria-label={isFullScreen ? 'Exit Full Screen' : 'Enter Full Screen'}
          >
            {isFullScreen ? <Minimize2 size={14} /> : <Maximize2 size={14} />}
          </button>

          <div className="cnv-dropdown-anchor">
            <button
              id="canvas-share-dropdown-btn"
              type="button"
              className="cnv-top-btn accent"
              onClick={() => {
                setResizeMenuOpen(false);
                setShareMenuOpen((v) => !v);
              }}
            >
              <Download size={13} />
              <span>Export</span>
              <ChevronDown size={13} />
            </button>

            {shareMenuOpen && (
              <div className="cnv-dropdown-panel share-dropdown">
                <div className="cnv-dropdown-head">Send to Studio Tool</div>
                <div className="cnv-dropdown-list">
                  <button
                    id="canvas-handoff-photo-btn"
                    type="button"
                    className="cnv-dropdown-item"
                    disabled={handoffBusy}
                    onClick={() => void handleHandoffToTool('photo')}
                  >
                    <span className="cnv-dropdown-item-l">
                      <ImageIcon size={14} color="#38bdf8" /> Touch Up in Photo
                    </span>
                    <span className="cnv-dropdown-meta">Grade &amp; retouch</span>
                  </button>
                  <button
                    id="canvas-handoff-cut-btn"
                    type="button"
                    className="cnv-dropdown-item"
                    disabled={handoffBusy}
                    onClick={() => void handleHandoffToTool('cut')}
                  >
                    <span className="cnv-dropdown-item-l">
                      <Scissors size={14} color="#facc15" /> Send to Cut
                    </span>
                    <span className="cnv-dropdown-meta">Title card / overlay</span>
                  </button>
                  <button
                    id="canvas-handoff-drive-btn"
                    type="button"
                    className="cnv-dropdown-item"
                    disabled={handoffBusy}
                    onClick={() => void handleSaveCanvasToDrive()}
                  >
                    <span className="cnv-dropdown-item-l">
                      <CloudUpload size={14} color="#22c55e" /> Save to Drive
                    </span>
                    <span className="cnv-dropdown-meta">
                      {DRIVE_API_URL ? 'R2 Upload' : 'drive.gleedwave.ai'}
                    </span>
                  </button>
                </div>
                <div className="cnv-dropdown-divider" />
                <div className="cnv-dropdown-head">Quick Download</div>
                <div className="cnv-dropdown-list">
                  <button
                    id="canvas-quick-export-png"
                    type="button"
                    className="cnv-dropdown-item"
                    onClick={() => void handleQuickExport('png')}
                  >
                    <span className="cnv-dropdown-item-l">
                      <FileImage size={14} /> PNG Image (2× HD)
                    </span>
                    <span className="cnv-dropdown-meta">Best for web</span>
                  </button>
                  <button
                    id="canvas-quick-export-jpg"
                    type="button"
                    className="cnv-dropdown-item"
                    onClick={() => void handleQuickExport('jpg')}
                  >
                    <span className="cnv-dropdown-item-l">
                      <FileImage size={14} /> JPG Image
                    </span>
                    <span className="cnv-dropdown-meta">Small file</span>
                  </button>
                  <button
                    id="canvas-quick-export-svg"
                    type="button"
                    className="cnv-dropdown-item"
                    onClick={() => void handleQuickExport('svg')}
                  >
                    <span className="cnv-dropdown-item-l">
                      <FileCode2 size={14} /> SVG Vector
                    </span>
                    <span className="cnv-dropdown-meta">Scalable</span>
                  </button>
                  <button
                    id="canvas-quick-export-pdf"
                    type="button"
                    className="cnv-dropdown-item"
                    onClick={() => void handleQuickExport('pdf')}
                  >
                    <span className="cnv-dropdown-item-l">
                      <FileText size={14} /> PDF Document
                    </span>
                    <span className="cnv-dropdown-meta">All pages</span>
                  </button>
                  <button
                    id="canvas-quick-export-json"
                    type="button"
                    className="cnv-dropdown-item"
                    onClick={() => void handleQuickExport('json')}
                  >
                    <span className="cnv-dropdown-item-l">
                      <FileCode2 size={14} /> Design JSON
                    </span>
                    <span className="cnv-dropdown-meta">Project schema</span>
                  </button>
                </div>
                <div className="cnv-dropdown-divider" />
                <button
                  id="canvas-export-open-btn"
                  type="button"
                  className="cnv-dropdown-item"
                  onClick={() => {
                    setShareMenuOpen(false);
                    setExportModalFormat('png');
                    setExportModalOpen(true);
                  }}
                >
                  <span className="cnv-dropdown-item-l">
                    <SlidersHorizontal size={14} /> Export options &amp; Drive R2…
                  </span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Main 2-Region Body: Canva Left Rail/Drawer + Right Canvas Column */}
      <div className="cnv-workspace-body">
        <LeftAssetRail
          activeTab={leftTab}
          onSelectTab={setLeftTab}
          activeTemplateId={doc.templateId}
          defaultTemplateCategory={activeDocumentCategory}
          defaultTemplateMediaType={activeDocumentMediaType}
          documentFilterKey={routeProjectId || doc.templateId || 'default'}
          onTemplateCategoryChange={handleTemplateCategoryChange}
          catalogEntries={catalogEntries}
          catalogLoading={catalogLoading}
          loadingTemplateId={loadingTemplateId}
          onSelectCatalogTemplate={(entry) => {
            void handleSelectCatalogTemplate(entry);
          }}
          onApplyBuiltInTemplate={handleApplyBuiltInTemplate}
          onAddElement={handleAddElement}
          onInsertStockPhoto={(photo) => handleInsertStockPhoto(photo)}
          onInsertGraphicLayer={(dataUrl, label, srcW, srcH) => {
            const maxDim = Math.round(Math.min(activePage.width, activePage.height) * 0.45);
            const ratio = srcW > 0 && srcH > 0 ? srcW / srcH : 1;
            const w = ratio >= 1 ? maxDim : Math.round(maxDim * ratio);
            const h = ratio >= 1 ? Math.round(maxDim / ratio) : maxDim;
            const id = createId('img');
            const layer: CanvasLayer = {
              id,
              kind: 'image',
              name: label,
              x: Math.round((activePage.width - w) / 2),
              y: Math.round((activePage.height - h) / 2),
              w: Math.max(96, w),
              h: Math.max(96, h),
              rotation: 0,
              opacity: 1,
              visible: true,
              locked: false,
              src: dataUrl,
              fit: 'contain',
              radius: 0,
              flipH: false,
              flipV: false,
              filters: { ...DEFAULT_FILTERS },
            };
            updateActivePage((p) => ({ ...p, layers: [...p.layers, layer] }));
            setSelectedIds([id]);
            showToast(`Inserted ${label} onto artboard.`);
          }}
          onCaptureCurrentCanvas={async () => {
            try {
              return await renderPageToCanvas(activePage, 1, false);
            } catch {
              return null;
            }
          }}
          onAddTextPreset={handleAddTextPreset}
          onAddFontPairing={handleAddFontPairing}
          onAddStyledTextPreset={handleAddStyledTextPreset}
          onApplyBrandColor={handleApplyBrandColor}
          onApplyBrandFont={handleApplyBrandFont}
          onApplyBrandTypography={handleApplyBrandTypography}
          onAddBrandText={handleAddBrandText}
          onInsertBrandLogo={handleInsertBrandLogo}
          uploads={uploads}
          onUploadFiles={(files, kind) => {
            void handleUploadFiles(files, kind);
          }}
          onInsertAsset={handleInsertAsset}
          onDeleteAsset={(id) => {
            void handleDeleteAsset(id);
          }}
          background={activePage.background}
          onUpdateBackground={handleUpdateBackground}
          layers={activePage.layers}
          selectedIds={selectedIds}
          onSelectLayer={(id, additive) => {
            if (additive) {
              setSelectedIds((prev) =>
                prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
              );
            } else {
              setSelectedIds([id]);
            }
          }}
          onToggleLayerVisible={(id) =>
            updateActivePage((p) => ({
              ...p,
              layers: p.layers.map((l) => (l.id === id ? { ...l, visible: !l.visible } : l)),
            }))
          }
          onToggleLayerLock={(id) =>
            updateActivePage((p) => ({
              ...p,
              layers: p.layers.map((l) => (l.id === id ? { ...l, locked: !l.locked } : l)),
            }))
          }
          onRenameLayer={(id, name) =>
            updateActivePage((p) => ({
              ...p,
              layers: p.layers.map((l) => (l.id === id ? { ...l, name } : l)),
            }))
          }
          onMoveLayerOrder={handleReorderLayer}
          onDeleteLayer={(id) => {
            updateActivePage((p) => ({
              ...p,
              layers: p.layers.filter((l) => l.id !== id),
            }));
            setSelectedIds((prev) => prev.filter((x) => x !== id));
          }}
          activeSmartTrendId={activeSmartTrendId}
          smartTrendAspect={smartTrendParams.aspect}
          smartTrendAnalysis={smartTrendAnalysis}
          smartTrendProgress={smartTrendProgress}
          onSelectSmartTrendAspect={handleSelectSmartTrendAspect}
          onApplySmartTrendTemplate={(tplId, photoOverride) => {
            void handleApplySmartTrendTemplate(tplId, photoOverride);
          }}
          onDropSmartTrendPhoto={(file) => {
            void handleDropSmartTrendPhoto(file);
          }}
          onSelectSmartTrendUpload={(asset) => {
            void handleSelectSmartTrendUpload(asset);
          }}
          onOpenSmartTrendInspector={() => setSmartTrendInspectorOpen(true)}
          onExportSmartTrendR2Json={handleExportSmartTrendR2Json}
          drawState={drawState}
          onChangeDrawState={(patch) => setDrawState((prev) => ({ ...prev, ...patch }))}
          onDoneDrawing={() => setLeftTab('design')}
          pageWidth={activePage.width}
          pageHeight={activePage.height}
          onInsertLogoLayers={(newLayers, optionalBg) => {
            updateActivePage((p) => ({
              ...p,
              ...(optionalBg ? { background: { ...p.background, ...optionalBg } } : {}),
              layers: [...p.layers, ...newLayers],
            }));
            if (newLayers[0]) {
              setSelectedIds([newLayers[0].id]);
              setRightPanelOverride('auto');
            }
            showToast(`Added ${newLayers[0]?.name || 'Logo'} to canvas`);
          }}
        />

        {/* Right Canvas Column: Contextual Property Bar directly above Artboard Stage & Bottom Bar */}
        <div className="cnv-stage-column">
          <TopPropertyBar
            selectedLayers={selectedLayers}
            background={activePage.background}
            brandFonts={activeKit.fonts}
            showCheckerboard={showCheckerboard}
            onToggleCheckerboard={() => setShowCheckerboard((v) => !v)}
            onUpdateBackground={handleUpdateBackground}
            onOpenBackgroundTab={() => setLeftTab('background')}
            onOpenFontsBrowser={() => {
              setRightPanelOverride('auto');
              setCtxSearchFocusSeq((s) => s + 1);
            }}
            onOpenSwapMarkBrowser={() => {
              setRightPanelOverride('auto');
              setCtxSearchFocusSeq((s) => s + 1);
            }}
            onUpdateSelected={handleUpdateSelected}
            onUpdateInterlockingMonogram={handleQuickFillUpdateMonogram}
            onReplaceSelectedImage={(file) => {
              void handleReplaceSelectedImage(file);
            }}
            onReplaceSelectedVideo={(file) => {
              void handleReplaceSelectedVideo(file);
            }}
            onAlign={handleAlign}
            onReorder={handleReorderSelected}
            onToggleLock={handleToggleLockSelected}
            onDuplicate={handleDuplicateSelected}
            onDelete={handleDeleteSelected}
            onGroup={handleGroupSelected}
            onUngroup={handleUngroupSelected}
          />

          <ArtboardStage
            pages={doc.pages}
            activePage={activePage}
            selectedIds={selectedIds}
            showCheckerboard={showCheckerboard}
            showGuides={showGuides}
            snapEnabled
            externalZoomCommand={externalZoomCommand}
            onToggleGuides={() => setShowGuides((v) => !v)}
            onSelectIds={(ids) => {
              setSelectedIds(ids);
              setRightPanelOverride('auto');
            }}
            onLiveUpdateLayers={updateActivePageLayersLive}
            onCommitLayersChange={finalizeLiveLayersChange}
            onUpdateLayer={handleUpdateLayer}
            onSelectPage={handleSelectPage}
            onAddPage={handleAddPage}
            onDuplicatePage={handleDuplicatePage}
            onMovePage={handleMovePage}
            onDeletePage={handleDeletePage}
            onRemoveBackground={(id) => void handleRemoveBackground(id)}
            onRestoreOriginalImage={handleRestoreOriginalImage}
            bgRemovalBusyLayerId={bgRemovalBusyLayerId}
            bgRemovalStatus={bgRemovalStatus}
            drawModeActive={leftTab === 'draw'}
            drawState={drawState}
            onCommitDrawnLayer={(newLayer) => {
              updateActivePage((p) => ({
                ...p,
                layers: [...p.layers, newLayer],
              }));
            }}
            onEraseDrawnLayer={(layerId) => {
              updateActivePage((p) => ({
                ...p,
                layers: p.layers.filter((l) => l.id !== layerId),
              }));
            }}
            onDropStockPhoto={(photo, pt) => {
              void handleInsertStockPhoto(photo, pt, true);
            }}
            onDropFiles={(files, pt) => {
              const first = files[0];
              if (
                activeSmartTrendId &&
                files.length === 1 &&
                first &&
                first.type.startsWith('image/')
              ) {
                void handleDropSmartTrendPhoto(first);
                return;
              }
              void handleDropStageFiles(files, pt);
            }}
            onDropUploadAsset={(assetId, pt) => {
              if (activeSmartTrendId) {
                const asset = uploads.find((u) => u.id === assetId);
                if (asset && asset.mediaType !== 'video' && !asset.mimeType.startsWith('video/')) {
                  void handleSelectSmartTrendUpload(asset);
                  return;
                }
              }
              handleDropUploadAsset(assetId, pt);
            }}
          />
        </div>

        {/* Right Context Inspector (Vector Boolean Tools, Fonts Browser & Swap Mark Browser) */}
        {(() => {
          const isMultiVector = selectedVectorLayers.length >= 2;
          const singleCtx =
            !isMultiVector &&
            selectedLayers.length === 1 &&
            (selectedLayers[0].kind === 'text' || selectedLayers[0].kind === 'shape')
              ? selectedLayers[0]
              : null;
          const activeCtxLayer = isMultiVector ? selectedVectorLayers[0] : singleCtx;
          const showContext =
            Boolean(activeCtxLayer) &&
            rightPanelOverride === 'auto' &&
            !smartTrendInspectorOpen &&
            !isFullScreen;
          if (!showContext || !activeCtxLayer) return null;
          return (
            <RightContextInspector
              layer={activeCtxLayer}
              selectedVectorLayers={isMultiVector ? selectedVectorLayers : []}
              hasQuickFill={Boolean(doc.quickFill)}
              focusSearchSeq={ctxSearchFocusSeq}
              vectorBooleanBusy={vectorBooleanBusy}
              outliningLayerId={outliningLayerId}
              onSwitchToQuickFill={() => {
                setRightPanelOverride('quickfill');
                setQuickFillOpen(true);
              }}
              onClose={() => {
                if (doc.quickFill) {
                  setRightPanelOverride('quickfill');
                  setQuickFillOpen(true);
                } else {
                  setRightPanelOverride('closed');
                }
              }}
              onUpdateLayer={handleUpdateLayer}
              onUpdateInterlockingMonogram={handleQuickFillUpdateMonogram}
              onSwapLogoMark={(mark) => {
                void handleQuickFillSwapLogoMark(mark);
              }}
              onRunVectorBoolean={(op) => {
                void handleRunVectorBoolean(op);
              }}
              onConvertToOutlines={(layerId) => {
                void handleConvertLayerToOutlines(layerId);
              }}
            />
          );
        })()}

        {/* Right Image Inspector (when an image layer is selected & not in Smart Trend / Quick Fill Inspector) */}
        {selectedImageLayer && !smartTrendInspectorOpen && !(doc.quickFill && quickFillOpen) && !isFullScreen && (
          <aside
            id="design-image-inspector"
            className="cnv-right-img-inspector"
            aria-label="Image Layer Inspector"
          >
            <div className="cnv-right-insp-head">
              <span>Image Layer</span>
              <span className="mono cnv-right-insp-dim">
                {Math.round(selectedImageLayer.w)}×{Math.round(selectedImageLayer.h)}
              </span>
            </div>

            <div className="cnv-right-insp-section">
              <div className="cnv-right-insp-label">Client-Side Cutout</div>
              <button
                id="design-inspector-remove-bg-btn"
                type="button"
                className="cnv-right-insp-primary-btn"
                disabled={bgRemovalBusyLayerId === selectedImageLayer.id}
                onClick={() => void handleRemoveBackground(selectedImageLayer.id)}
              >
                {bgRemovalBusyLayerId === selectedImageLayer.id ? (
                  <>
                    <Loader2 size={13} className="spin" />
                    <span>{bgRemovalStatus || 'Removing…'}</span>
                  </>
                ) : (
                  <>
                    <Sparkles size={13} />
                    <span>Remove Background</span>
                  </>
                )}
              </button>

              {selectedImageLayer.originalSrc && (
                <button
                  id="design-inspector-restore-bg-btn"
                  type="button"
                  className="cnv-right-insp-secondary-btn"
                  disabled={bgRemovalBusyLayerId === selectedImageLayer.id}
                  onClick={() => handleRestoreOriginalImage(selectedImageLayer.id)}
                >
                  <RotateCcw size={13} />
                  <span>Restore Original</span>
                </button>
              )}
              <p className="cnv-right-insp-hint">
                Runs 100% locally in your browser (zero server GPU). Swaps to a transparent PNG in
                one undoable step.
              </p>
            </div>
          </aside>
        )}

        {/* Right Smart Trend Inspector (live editing without re-running background removal) */}
        {activeSmartTrendId && (
          <SmartTrendInspector
            open={smartTrendInspectorOpen}
            onClose={() => setSmartTrendInspectorOpen(false)}
            templateId={activeSmartTrendId}
            analysis={smartTrendAnalysis}
            params={smartTrendParams}
            analyzingProgress={smartTrendProgress}
            uploads={uploads}
            onSwitchTemplate={(id) => {
              void handleApplySmartTrendTemplate(id);
            }}
            onUpdateParams={handleUpdateSmartTrendParams}
            onSwapPhotoFile={(file) => {
              void handleDropSmartTrendPhoto(file);
            }}
            onSwapPhotoAsset={(asset) => {
              void handleSelectSmartTrendUpload(asset);
            }}
            onAutoContrastHeadline={() => {
              void handleAutoContrastHeadline();
            }}
            onExportR2Json={handleExportSmartTrendR2Json}
          />
        )}

        {/* Right Quick Fill Inspector (Starter-Pack Logos, Flyers & Signs, Collages) */}
        {doc.quickFill &&
          !smartTrendInspectorOpen &&
          !isFullScreen &&
          !(
            (selectedVectorLayers.length >= 2 ||
              (selectedLayers.length === 1 &&
                (selectedLayers[0].kind === 'text' || selectedLayers[0].kind === 'shape'))) &&
            rightPanelOverride === 'auto'
          ) && (
            <QuickFillInspector
              open={quickFillOpen}
              onClose={() => setQuickFillOpen(false)}
              quickFill={doc.quickFill}
              page={activePage}
              uploads={uploads}
              onUpdateLayerText={(layerId, nextText) =>
                handleUpdateLayer(layerId, { text: nextText })
              }
              onUpdateCircularBadge={handleQuickFillUpdateCircularBadge}
              onUpdateInterlockingMonogram={handleQuickFillUpdateMonogram}
              onSwapLogoMark={(mark) => {
                void handleQuickFillSwapLogoMark(mark);
              }}
              onApplyPalette={handleQuickFillApplyPalette}
              onToggleTransparentBg={handleQuickFillToggleTransparentBg}
              onReplaceSlotPhotoFile={(layerId, file) => {
                void handleQuickFillReplaceSlotFile(layerId, file);
              }}
              onReplaceSlotPhotoUrl={handleQuickFillReplaceSlotUrl}
              onUpdateBackground={handleUpdateBackground}
              onUpdateCollageGap={handleQuickFillCollageGap}
              onExportTransparentPng={() => {
                setExportModalFormat('png');
                setExportModalOpen(true);
              }}
            />
          )}
      </div>

      {quickToast && (
        <div className="cnv-toast" role="status">
          <Check size={13} />
          <span>{quickToast}</span>
        </div>
      )}

      <ExportModal
        key={exportModalOpen ? exportModalFormat : 'closed'}
        open={exportModalOpen}
        onClose={() => setExportModalOpen(false)}
        initialFormat={exportModalFormat}
        projectName={projectName}
        doc={doc}
        pages={doc.pages}
        activePage={activePage}
        onConvertPageToOutlines={handleConvertPageToOutlines}
      />

      <ProUpgradeModal
        open={Boolean(proModalTemplate)}
        templateTitle={proModalTemplate ?? undefined}
        onClose={() => setProModalTemplate(null)}
      />
    </div>
  );
}
