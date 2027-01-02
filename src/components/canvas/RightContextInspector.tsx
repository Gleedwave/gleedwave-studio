import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Check,
  Combine,
  Diff,
  Layers2,
  Loader2,
  Search,
  Shapes,
  Sparkles,
  Spline,
  SquareMinus,
  Type,
  Wand2,
  X,
} from 'lucide-react';
import type { CanvasLayer, InterlockingMonogramConfig } from './types';
import type { VectorBooleanOp } from '../../design/vectorBooleans';
import {
  ensureFontLoaded,
  extractPrimaryFontFamily,
  FALLBACK_CURATED_FONTS,
  fetchFontsIndex,
  getCachedFontsIndex,
  type CuratedFontEntry,
  type GoogleFontCategory,
} from '../../utils/fontLibrary';
import {
  fetchLogoMarksManifest,
  fetchLogoMarkSvg,
  getCachedLogoMarksManifest,
  LOGO_MARK_CATEGORIES,
  renderEditableLetterMarkSvg,
  type LogoMarkCategory,
  type LogoMarkItem,
  type LogoMarksManifest,
} from '../../utils/logoMarksLibrary';
import { LogoMarkPreview } from './LogoMarkPreview';

const MARK_CATEGORY_SHORT_LABELS: Record<LogoMarkCategory, string> = {
  'Botanical & Floral': 'Botanical',
  'Café, Food & Bakery': 'Café & Food',
  'Craft, Salon & Local Business': 'Craft & Salon',
  'Outdoor, Coastal & Lifestyle': 'Outdoor',
  Animals: 'Animals',
  Birds: 'Birds',
  Trees: 'Trees',
  'Letter Styles': 'Letter Styles',
};

type FontBrowserCategory = 'all' | GoogleFontCategory | 'editorial';

const FONT_BROWSER_CATEGORIES: Array<{ id: FontBrowserCategory; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'serif', label: 'Serif' },
  { id: 'sans-serif', label: 'Sans' },
  { id: 'display', label: 'Display' },
  { id: 'handwriting', label: 'Script' },
  { id: 'monospace', label: 'Mono' },
  { id: 'editorial', label: 'Editorial' },
];

const EDITORIAL_FONT_SET = new Set([
  'playfair display',
  'cormorant garamond',
  'fraunces',
  'cinzel',
  'abril fatface',
  'bodoni moda',
  'dm serif display',
  'libre baskerville',
  'lora',
  'eb garamond',
  'spectral',
  'newsreader',
  'bricolage grotesque',
  'syne',
  'prata',
  'italiana',
  'yeseva one',
  'marcellus',
  'cormorant',
  'crimson pro',
  'instrument serif',
  'unna',
  'rozha one',
  'young serif',
]);

const FONT_PAGE_CHUNK = 80;

interface LazyFontRowProps {
  entry: CuratedFontEntry;
  isActive: boolean;
  scrollRoot: HTMLElement | null;
  onSelect: (entry: CuratedFontEntry) => void;
}

const LazyFontRow = memo(function LazyFontRow({
  entry,
  isActive,
  scrollRoot,
  onSelect,
}: LazyFontRowProps) {
  const btnRef = useRef<HTMLButtonElement | null>(null);
  const [loaded, setLoaded] = useState(Boolean(entry.bundled));

  useEffect(() => {
    const el = btnRef.current;
    if (!el || loaded) return;
    if (typeof IntersectionObserver === 'undefined') {
      void ensureFontLoaded(entry.family, 400).then(() => setLoaded(true));
      return;
    }
    let cancelled = false;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          observer.disconnect();
          void ensureFontLoaded(entry.family, 400).then(() => {
            if (!cancelled) setLoaded(true);
          });
        }
      },
      { root: scrollRoot, rootMargin: '180px 0px' },
    );
    observer.observe(el);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [entry.family, loaded, scrollRoot]);

  const categoryLabel =
    entry.category === 'sans-serif'
      ? 'Sans'
      : entry.category === 'handwriting'
        ? 'Script'
        : entry.category === 'monospace'
          ? 'Mono'
          : entry.category === 'serif'
            ? 'Serif'
            : 'Display';

  return (
    <button
      ref={btnRef}
      type="button"
      role="option"
      aria-selected={isActive}
      className={`cnv-ctx-font-row${isActive ? ' active' : ''}`}
      onMouseEnter={() => {
        if (!loaded) {
          void ensureFontLoaded(entry.family, 400).then(() => setLoaded(true));
        }
      }}
      onClick={() => onSelect(entry)}
    >
      <span className="cnv-ctx-font-sample" style={{ fontFamily: entry.cssStack }}>
        {entry.family}
      </span>
      <span className="cnv-ctx-font-right">
        <span className="cnv-ctx-font-tag">{categoryLabel}</span>
        {isActive && <Check size={12} className="cnv-ctx-font-check" />}
      </span>
    </button>
  );
});

interface RightContextInspectorProps {
  layer: CanvasLayer;
  selectedVectorLayers?: CanvasLayer[];
  hasQuickFill: boolean;
  focusSearchSeq?: number;
  vectorBooleanBusy?: VectorBooleanOp | null;
  outliningLayerId?: string | null;
  onSwitchToQuickFill: () => void;
  onClose: () => void;
  onUpdateLayer: (layerId: string, patch: Partial<CanvasLayer>) => void;
  onUpdateInterlockingMonogram?: (
    layerId: string,
    patch: Partial<InterlockingMonogramConfig>,
  ) => void;
  onSwapLogoMark?: (mark: LogoMarkItem) => void;
  onRunVectorBoolean?: (op: VectorBooleanOp) => void;
  onConvertToOutlines?: (layerId: string) => void;
}

export function RightContextInspector({
  layer,
  selectedVectorLayers = [],
  hasQuickFill,
  focusSearchSeq = 0,
  vectorBooleanBusy = null,
  outliningLayerId = null,
  onSwitchToQuickFill,
  onClose,
  onUpdateLayer,
  onUpdateInterlockingMonogram,
  onSwapLogoMark,
  onRunVectorBoolean,
  onConvertToOutlines,
}: RightContextInspectorProps) {
  const isMultiVectorBooleans = selectedVectorLayers.length >= 2;
  const isText = !isMultiVectorBooleans && layer.kind === 'text';
  const isIconOrShape = !isMultiVectorBooleans && layer.kind === 'shape';
  const isLogoMark =
    isIconOrShape &&
    (layer.smartRole === 'logo-icon' ||
      Boolean(layer.logoMarkId) ||
      Boolean(layer.logoMarkUrl));
  const isMonogramLayer = !isMultiVectorBooleans && Boolean(layer.interlockingMonogram);
  const canSimplifySingle =
    isIconOrShape &&
    !layer.circularBadge &&
    !layer.interlockingMonogram &&
    !layer.editableLetterMark &&
    (layer.shapeType === 'svg-path' || layer.shapeType === 'custom-svg');

  // Fonts catalog state
  const [fontCatalog, setFontCatalog] = useState<CuratedFontEntry[]>(
    () => getCachedFontsIndex() ?? FALLBACK_CURATED_FONTS,
  );
  const [fontsLoading, setFontsLoading] = useState(false);
  const [fontQuery, setFontQuery] = useState('');
  const [fontCategory, setFontCategory] = useState<FontBrowserCategory>('all');
  const [visibleFontCount, setVisibleFontCount] = useState(FONT_PAGE_CHUNK);
  const [fontsLoadedTick, setFontsLoadedTick] = useState(0);
  const [fontScrollEl, setFontScrollEl] = useState<HTMLDivElement | null>(null);
  const fontSearchInputRef = useRef<HTMLInputElement | null>(null);
  const markSearchInputRef = useRef<HTMLInputElement | null>(null);

  // Marks catalog state
  const [marksManifest, setMarksManifest] = useState<LogoMarksManifest | null>(() =>
    getCachedLogoMarksManifest(),
  );
  const [marksLoading, setMarksLoading] = useState(false);
  const [activeMarkCategory, setActiveMarkCategory] = useState<LogoMarkCategory>(
    LOGO_MARK_CATEGORIES[0],
  );
  const isCircularSeal = !isMultiVectorBooleans && Boolean(layer.circularBadge);
  const [markQuery, setMarkQuery] = useState('');
  const [swappingMarkId, setSwappingMarkId] = useState<string | null>(null);
  const [letterFontMode, setLetterFontMode] = useState(false);

  // Reset letterFontMode if layer stops being an editableLetterMark or circularBadge
  useEffect(() => {
    if (!layer.editableLetterMark && !layer.circularBadge) setLetterFontMode(false);
  }, [layer.id, layer.editableLetterMark, layer.circularBadge]);

  const showFontsBrowser =
    !isMultiVectorBooleans &&
    (isText || ((Boolean(layer.editableLetterMark) || isCircularSeal) && letterFontMode));

  // Focus search input when triggered from TopPropertyBar ("Font Name" pill or "Swap Mark" button)
  useEffect(() => {
    if (!focusSearchSeq) return;
    if (showFontsBrowser) {
      fontSearchInputRef.current?.focus();
      fontSearchInputRef.current?.select();
    } else if (isCircularSeal) {
      setLetterFontMode(true);
    } else if (isIconOrShape) {
      markSearchInputRef.current?.focus();
      markSearchInputRef.current?.select();
    }
  }, [focusSearchSeq, showFontsBrowser, isCircularSeal, isIconOrShape]);

  // Lazy-load full Google Fonts catalog (1,961+ fonts) when Fonts Browser is shown
  useEffect(() => {
    if (!showFontsBrowser) return;
    const cached = getCachedFontsIndex();
    if (cached && cached.length > FALLBACK_CURATED_FONTS.length) {
      setFontCatalog(cached);
      return;
    }
    let cancelled = false;
    setFontsLoading(true);
    void fetchFontsIndex().then((entries) => {
      if (!cancelled) {
        setFontCatalog(entries);
        setFontsLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isText]);

  // Lazy-load R2 logo-marks manifest when an icon/shape is selected
  useEffect(() => {
    if (!isIconOrShape) return;
    const cached = getCachedLogoMarksManifest();
    if (cached) {
      setMarksManifest(cached);
      return;
    }
    let cancelled = false;
    setMarksLoading(true);
    void fetchLogoMarksManifest().then((m) => {
      if (!cancelled) {
        setMarksManifest(m);
        setMarksLoading(false);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [isIconOrShape]);

  // Auto-select the active mark's category when opening
  useEffect(() => {
    if (!marksManifest || !layer.logoMarkId) return;
    const found = marksManifest.marks.find((m) => m.id === layer.logoMarkId);
    if (found && (LOGO_MARK_CATEGORIES as readonly string[]).includes(found.category)) {
      setActiveMarkCategory(found.category as LogoMarkCategory);
    }
  }, [marksManifest, layer.logoMarkId]);

  // Reset pagination when filter/query changes
  useEffect(() => {
    setVisibleFontCount(FONT_PAGE_CHUNK);
  }, [fontQuery, fontCategory]);

  const activeFontFamily = useMemo(
    () => extractPrimaryFontFamily(layer.fontFamily || 'Inter') || 'Inter',
    [layer.fontFamily],
  );

  const filteredFonts = useMemo(() => {
    const q = fontQuery.trim().toLowerCase();
    return fontCatalog.filter((entry) => {
      if (fontCategory === 'editorial') {
        if (!EDITORIAL_FONT_SET.has(entry.family.toLowerCase())) return false;
      } else if (fontCategory !== 'all' && entry.category !== fontCategory) {
        return false;
      }
      if (!q) return true;
      return (
        entry.family.toLowerCase().includes(q) ||
        entry.category.toLowerCase().includes(q) ||
        entry.styleGroup.toLowerCase().includes(q)
      );
    });
  }, [fontCatalog, fontCategory, fontQuery]);

  const visibleFonts = useMemo(
    () => filteredFonts.slice(0, visibleFontCount),
    [filteredFonts, visibleFontCount],
  );

  const handleFontListScroll = useCallback(() => {
    if (!fontScrollEl) return;
    const remaining =
      fontScrollEl.scrollHeight - fontScrollEl.scrollTop - fontScrollEl.clientHeight;
    if (remaining < 240 && visibleFontCount < filteredFonts.length) {
      setVisibleFontCount((prev) => Math.min(filteredFonts.length, prev + FONT_PAGE_CHUNK));
    }
  }, [fontScrollEl, visibleFontCount, filteredFonts.length]);

  const handleSelectFont = useCallback(
    async (entry: CuratedFontEntry) => {
      if (layer.circularBadge) {
        onUpdateLayer(layer.id, {
          circularBadge: {
            ...layer.circularBadge,
            fontFamily: entry.cssStack,
          },
        });
        await ensureFontLoaded(entry.family, 600);
        if (typeof document !== 'undefined' && 'fonts' in document) {
          try {
            await document.fonts.load(`600 48px "${entry.family}"`);
          } catch {
            // non-blocking
          }
        }
        setFontsLoadedTick((t) => t + 1);
        return;
      }
      if (layer.editableLetterMark) {
        const nextConfig = {
          ...layer.editableLetterMark,
          fontFamily: entry.cssStack,
        };
        onUpdateLayer(layer.id, {
          editableLetterMark: nextConfig,
          customSvg: renderEditableLetterMarkSvg(nextConfig, layer.id),
        });
        await ensureFontLoaded(entry.family, 600);
        if (typeof document !== 'undefined' && 'fonts' in document) {
          try {
            await document.fonts.load(`600 48px "${entry.family}"`);
          } catch {
            // non-blocking
          }
        }
        setFontsLoadedTick((t) => t + 1);
        return;
      }
      const w = layer.fontWeight ?? 400;
      const st = layer.fontStyle ?? 'normal';
      onUpdateLayer(layer.id, { fontFamily: entry.cssStack });
      await ensureFontLoaded(entry.family, w);
      if (typeof document !== 'undefined' && 'fonts' in document) {
        try {
          await document.fonts.load(
            `${st === 'italic' ? 'italic ' : ''}${w} 32px "${entry.family}"`,
          );
        } catch {
          // non-blocking
        }
      }
      setFontsLoadedTick((t) => t + 1);
    },
    [layer.id, layer.fontWeight, layer.fontStyle, layer.editableLetterMark, onUpdateLayer],
  );

  const filteredMarks = useMemo(() => {
    if (!marksManifest) return [];
    const q = markQuery.trim().toLowerCase();
    if (q) {
      return marksManifest.marks.filter(
        (m) =>
          m.name.toLowerCase().includes(q) ||
          m.id.toLowerCase().includes(q) ||
          m.category.toLowerCase().includes(q) ||
          (m.tags ?? []).some((t) => t.toLowerCase().includes(q)),
      );
    }
    return marksManifest.marks.filter((m) => m.category === activeMarkCategory);
  }, [marksManifest, activeMarkCategory, markQuery]);

  const handlePickMark = useCallback(
    async (mark: LogoMarkItem) => {
      setSwappingMarkId(mark.id);
      try {
        if (isLogoMark && onSwapLogoMark) {
          onSwapLogoMark(mark);
        } else {
          const svgMarkup = await fetchLogoMarkSvg(mark.url);
          if (svgMarkup) {
            const isEditableLetter =
              mark.kind === 'editable-letter-mark' || svgMarkup.includes('{{LETTER}}');
            if (isEditableLetter) {
              const nextConfig = {
                templateSvg: svgMarkup,
                letter: layer.editableLetterMark?.letter || mark.defaultLetter || 'A',
                fontFamily:
                  layer.editableLetterMark?.fontFamily ||
                  mark.defaultFontFamily ||
                  '"Playfair Display", Georgia, serif',
              };
              const primaryFam = extractPrimaryFontFamily(nextConfig.fontFamily);
              if (primaryFam) void ensureFontLoaded(primaryFam, 600);
              onUpdateLayer(layer.id, {
                shapeType: 'custom-svg',
                editableLetterMark: nextConfig,
                customSvg: renderEditableLetterMarkSvg(nextConfig, layer.id),
                logoMarkId: mark.id,
                logoMarkUrl: mark.url,
                interlockingMonogram: undefined,
                name: mark.name,
              });
            } else {
              onUpdateLayer(layer.id, {
                shapeType: 'custom-svg',
                editableLetterMark: undefined,
                customSvg: svgMarkup,
                logoMarkId: mark.id,
                logoMarkUrl: mark.url,
                interlockingMonogram: undefined,
                name: mark.name,
              });
            }
          }
        }
      } finally {
        setTimeout(() => setSwappingMarkId(null), 220);
      }
    },
    [isLogoMark, onSwapLogoMark, layer.id, layer.editableLetterMark, onUpdateLayer],
  );

  const targetVectorLayer = isMultiVectorBooleans ? selectedVectorLayers[0] : layer;

  return (
    <aside
      id="design-right-context-inspector"
      className="cnv-smart-inspector cnv-ctx-inspector"
      aria-label={
        isMultiVectorBooleans
          ? 'Vector Boolean Tools'
          : isText
            ? 'Fonts Browser'
            : 'Swap Mark Browser'
      }
      data-context-mode={isMultiVectorBooleans ? 'vector-booleans' : isText ? 'text' : 'icon'}
      data-fonts-tick={fontsLoadedTick}
    >
      <div className="cnv-si-head">
        <div className="cnv-si-title-wrap">
          <span className="cnv-si-badge">
            {isMultiVectorBooleans ? (
              <Combine size={11} />
            ) : isText ? (
              <Type size={11} />
            ) : (
              <Shapes size={11} />
            )}
            {isMultiVectorBooleans
              ? 'Vector Path'
              : isText
                ? 'Fonts'
                : isMonogramLayer
                  ? 'Letter Mark'
                  : 'Swap Mark'}
          </span>
          <h3 className="cnv-si-title" data-testid="ctx-active-font-label">
            {isMultiVectorBooleans
              ? `Boolean Tools (${selectedVectorLayers.length})`
              : isText
                ? activeFontFamily
                : layer.name || 'Logo Mark'}
          </h3>
        </div>
        <button
          type="button"
          className="cnv-icon-btn"
          onClick={onClose}
          title="Close Inspector"
          aria-label="Close Inspector"
        >
          <X size={14} />
        </button>
      </div>

      {hasQuickFill && (
        <div className="cnv-ctx-mode-tabs" role="tablist" aria-label="Right inspector mode">
          <button
            type="button"
            role="tab"
            aria-selected="true"
            className="cnv-ctx-mode-tab active"
          >
            {isMultiVectorBooleans ? (
              <Combine size={12} />
            ) : isText ? (
              <Type size={12} />
            ) : (
              <Shapes size={12} />
            )}
            <span>
              {isMultiVectorBooleans ? 'Path Ops' : isText ? 'Fonts' : 'Swap Mark'}
            </span>
          </button>
          <button
            type="button"
            role="tab"
            aria-selected="false"
            className="cnv-ctx-mode-tab"
            onClick={onSwitchToQuickFill}
          >
            <Sparkles size={12} />
            <span>Quick Fill</span>
          </button>
        </div>
      )}

      {/* ==================== VECTOR BOOLEAN OPERATIONS (2+ SHAPES) ==================== */}
      {isMultiVectorBooleans && (
        <div className="cnv-si-scroll" data-testid="ctx-vector-booleans-section">
          <section className="cnv-si-section">
            <div className="cnv-si-sec-head">
              <span>Boolean Operations</span>
              <span className="cnv-ctx-meta">{selectedVectorLayers.length} shapes</span>
            </div>

            <div className="cnv-vec-bool-grid" role="group" aria-label="Vector boolean operations">
              {(
                [
                  {
                    op: 'unite' as const,
                    label: 'Unite',
                    hint: 'Combine all shapes into one',
                    Icon: Combine,
                  },
                  {
                    op: 'subtract' as const,
                    label: 'Subtract',
                    hint: 'Cut upper shapes from target',
                    Icon: SquareMinus,
                  },
                  {
                    op: 'intersect' as const,
                    label: 'Intersect',
                    hint: 'Keep overlapping region only',
                    Icon: Layers2,
                  },
                  {
                    op: 'exclude' as const,
                    label: 'Exclude',
                    hint: 'Punch out overlapping regions',
                    Icon: Diff,
                  },
                ] as const
              ).map(({ op, label, hint, Icon }) => {
                const isBusy = vectorBooleanBusy === op;
                return (
                  <button
                    key={op}
                    id={`ctx-boolean-${op}-btn`}
                    type="button"
                    className={`cnv-vec-bool-btn${isBusy ? ' busy' : ''}`}
                    title={hint}
                    disabled={Boolean(vectorBooleanBusy) || !onRunVectorBoolean}
                    onClick={() => onRunVectorBoolean?.(op)}
                  >
                    {isBusy ? <Loader2 size={15} className="spin" /> : <Icon size={15} />}
                    <span className="cnv-vec-bool-label">{label}</span>
                  </button>
                );
              })}
            </div>

            <button
              id="ctx-boolean-simplify-btn"
              type="button"
              className="cnv-vec-action-btn"
              style={{ marginTop: 8 }}
              disabled={Boolean(vectorBooleanBusy) || !onRunVectorBoolean}
              onClick={() => onRunVectorBoolean?.('simplify')}
              title="Smooth and reduce Bézier anchor points across selected shapes"
            >
              {vectorBooleanBusy === 'simplify' ? (
                <Loader2 size={14} className="spin" />
              ) : (
                <Wand2 size={14} />
              )}
              <span>Simplify Paths</span>
            </button>
          </section>

          <section className="cnv-si-section">
            <div className="cnv-si-sec-head">
              <span>Target Style Layer</span>
              <span className="cnv-ctx-meta">Preserved</span>
            </div>
            <div className="cnv-vec-target-card">
              <span
                className="cnv-vec-target-swatch"
                style={{
                  background:
                    targetVectorLayer.fill && targetVectorLayer.fill !== 'transparent'
                      ? targetVectorLayer.fill
                      : '#2563eb',
                }}
              />
              <div className="cnv-vec-target-meta">
                <strong>{targetVectorLayer.name || 'Vector Shape'}</strong>
                <span>
                  Fill, stroke &amp; opacity ({Math.round(targetVectorLayer.opacity * 100)}%) kept
                  in one undoable step.
                </span>
              </div>
            </div>
          </section>
        </div>
      )}

      {/* ==================== FULL CANVA-STYLE FONTS BROWSER ==================== */}
      {showFontsBrowser && (
        <div className="cnv-ctx-browser-body" data-testid="ctx-font-picker-section">
          {(layer.editableLetterMark || isCircularSeal) && letterFontMode && (
            <div style={{ padding: '8px 12px 0' }}>
              <button
                type="button"
                className="cnv-qf-cat-pill"
                onClick={() => setLetterFontMode(false)}
              >
                ← Back to {isCircularSeal ? 'Circular Seal' : 'Swap Mark'}
              </button>
            </div>
          )}
          {isText && onConvertToOutlines && (
            <div className="cnv-ctx-outline-bar">
              <button
                id="ctx-convert-outlines-btn"
                type="button"
                className="cnv-vec-action-btn"
                disabled={outliningLayerId === layer.id}
                onClick={() => onConvertToOutlines(layer.id)}
                title="Convert text glyphs into raw editable SVG Bézier paths"
              >
                {outliningLayerId === layer.id ? (
                  <Loader2 size={14} className="spin" />
                ) : (
                  <Spline size={14} />
                )}
                <span>
                  {outliningLayerId === layer.id ? 'Converting…' : 'Convert to Outlines'}
                </span>
              </button>
            </div>
          )}
          <div className="cnv-ctx-browser-controls">
            <div className="cnv-ctx-search-wrap">
              <Search size={13} className="cnv-ctx-search-icon" />
              <input
                ref={fontSearchInputRef}
                id="ctx-font-search-input"
                type="search"
                className="cnv-ctx-search-input"
                value={fontQuery}
                onChange={(e) => setFontQuery(e.target.value)}
                placeholder={`Search ${fontCatalog.length.toLocaleString()} Google Fonts…`}
                aria-label="Search Google Fonts"
              />
            </div>

            <div className="cnv-qf-cat-pills" role="tablist" aria-label="Font categories">
              {FONT_BROWSER_CATEGORIES.map((cat) => (
                <button
                  key={cat.id}
                  type="button"
                  role="tab"
                  aria-selected={fontCategory === cat.id}
                  className={`cnv-qf-cat-pill${fontCategory === cat.id ? ' active' : ''}`}
                  onClick={() => setFontCategory(cat.id)}
                >
                  {cat.label}
                </button>
              ))}
            </div>

            <div className="cnv-ctx-count-bar">
              <span>
                {fontsLoading
                  ? 'Loading Google Fonts…'
                  : `${filteredFonts.length.toLocaleString()} fonts`}
              </span>
              <span className="cnv-ctx-meta">
                {layer.circularBadge
                  ? extractPrimaryFontFamily(layer.circularBadge.fontFamily) || 'Cinzel'
                  : layer.editableLetterMark
                    ? extractPrimaryFontFamily(layer.editableLetterMark.fontFamily) || 'Playfair Display'
                    : activeFontFamily}
              </span>
            </div>
          </div>

          <div
            ref={setFontScrollEl}
            className="cnv-ctx-font-catalog-scroll"
            role="listbox"
            aria-label="Google Fonts catalog"
            onScroll={handleFontListScroll}
          >
            {visibleFonts.length === 0 ? (
              <div className="cnv-qf-marks-loading">
                No fonts match &ldquo;{fontQuery}&rdquo;
              </div>
            ) : (
              visibleFonts.map((entry) => {
                const currentFam = layer.circularBadge
                  ? extractPrimaryFontFamily(layer.circularBadge.fontFamily) || 'Cinzel'
                  : layer.editableLetterMark
                    ? extractPrimaryFontFamily(layer.editableLetterMark.fontFamily) || 'Playfair Display'
                    : activeFontFamily;
                return (
                  <LazyFontRow
                    key={entry.id}
                    entry={entry}
                    isActive={currentFam.toLowerCase() === entry.family.toLowerCase()}
                    scrollRoot={fontScrollEl}
                    onSelect={(e) => void handleSelectFont(e)}
                  />
                );
              })
            )}

            {visibleFontCount < filteredFonts.length && (
              <button
                type="button"
                className="cnv-ctx-load-more"
                onClick={() =>
                  setVisibleFontCount((prev) =>
                    Math.min(filteredFonts.length, prev + FONT_PAGE_CHUNK),
                  )
                }
              >
                Load more ({filteredFonts.length - visibleFontCount} remaining)
              </button>
            )}
          </div>
        </div>
      )}

      {/* ==================== ICON / CIRCULAR SEAL / SWAP MARK BROWSER ==================== */}
      {isIconOrShape && !showFontsBrowser && (
        <div className="cnv-si-scroll">
          {layer.circularBadge && (() => {
            const cb = layer.circularBadge;
            const activeRingStyle = cb.ringStyle ?? (cb.showRings === false ? 'none' : 'double');
            const activeRadius = Math.round(cb.radius ?? 402);
            const activeSpread = Number((cb.spread ?? 0.24).toFixed(2));
            const patchSeal = (patch: Partial<typeof cb>) => {
              onUpdateLayer(layer.id, {
                circularBadge: { ...cb, ...patch },
              });
            };
            return (
              <section className="cnv-si-section" data-testid="ctx-circular-seal-section">
                <div className="cnv-si-sec-head">
                  <span>Circular Seal Text</span>
                  <span className="cnv-ctx-meta">Live Arc</span>
                </div>

                <label className="cnv-si-label" htmlFor="ctx-seal-top-input">
                  Top Arc Text
                </label>
                <input
                  id="ctx-seal-top-input"
                  type="text"
                  className="cnv-si-input"
                  value={cb.topText}
                  placeholder="BRAND NAME"
                  onChange={(e) => patchSeal({ topText: e.target.value })}
                />

                <label className="cnv-si-label" htmlFor="ctx-seal-bottom-input" style={{ marginTop: 8 }}>
                  Bottom Arc Text
                </label>
                <input
                  id="ctx-seal-bottom-input"
                  type="text"
                  className="cnv-si-input"
                  value={cb.bottomText}
                  placeholder="TAGLINE • EST 2026"
                  onChange={(e) => patchSeal({ bottomText: e.target.value })}
                />

                <div className="cnv-si-label" style={{ marginTop: 10 }}>
                  Divider
                </div>
                <div className="cnv-seal-pill-row" role="radiogroup" aria-label="Seal divider">
                  {(
                    [
                      ['•', '• Dot'],
                      ['★', '★ Star'],
                      ['none', 'None'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      id={`ctx-seal-divider-${val === '•' ? 'dot' : val === '★' ? 'star' : 'none'}`}
                      type="button"
                      className={`cnv-qf-cat-pill${cb.divider === val ? ' active' : ''}`}
                      onClick={() => patchSeal({ divider: val })}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="cnv-si-label" style={{ marginTop: 10 }}>
                  Ring Style
                </div>
                <div className="cnv-seal-pill-row" role="radiogroup" aria-label="Seal ring style">
                  {(
                    [
                      ['double', 'Double'],
                      ['single', 'Single'],
                      ['dashed', 'Dashed'],
                      ['none', 'No Ring'],
                    ] as const
                  ).map(([val, label]) => (
                    <button
                      key={val}
                      type="button"
                      className={`cnv-qf-cat-pill${activeRingStyle === val ? ' active' : ''}`}
                      onClick={() =>
                        patchSeal({ ringStyle: val, showRings: val !== 'none' })
                      }
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <label className="cnv-slider-row" style={{ marginTop: 10 }}>
                  <div className="cnv-slider-head">
                    <span>Arc Radius</span>
                    <span className="mono">{activeRadius}</span>
                  </div>
                  <input
                    id="ctx-seal-radius-slider"
                    type="range"
                    min={300}
                    max={440}
                    step={2}
                    value={activeRadius}
                    onChange={(e) => {
                      const nextR = Number(e.target.value);
                      patchSeal({
                        radius: nextR,
                        outerRingRadius: Math.min(486, nextR + 68),
                        innerRingRadius: Math.max(210, nextR - 68),
                      });
                    }}
                  />
                </label>

                <label className="cnv-slider-row" style={{ marginTop: 8 }}>
                  <div className="cnv-slider-head">
                    <span>Curve / Spread</span>
                    <span className="mono">{activeSpread.toFixed(2)}em</span>
                  </div>
                  <input
                    id="ctx-seal-spread-slider"
                    type="range"
                    min={0.06}
                    max={0.42}
                    step={0.02}
                    value={activeSpread}
                    onChange={(e) => patchSeal({ spread: Number(e.target.value) })}
                  />
                </label>

                <div className="cnv-ctx-dim-grid" style={{ marginTop: 10 }}>
                  <div>
                    <span className="cnv-si-label">Arc Font</span>
                    <button
                      id="ctx-seal-font-btn"
                      type="button"
                      className="cnv-qf-cat-pill"
                      style={{
                        width: '100%',
                        height: 32,
                        textAlign: 'left',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                      onClick={() => setLetterFontMode(true)}
                    >
                      {extractPrimaryFontFamily(cb.fontFamily) || 'Cinzel'}
                    </button>
                  </div>
                  <div>
                    <label className="cnv-si-label" htmlFor="ctx-seal-color-input">
                      Color
                    </label>
                    <input
                      id="ctx-seal-color-input"
                      type="color"
                      className="cnv-si-input"
                      style={{ padding: 2, height: 32 }}
                      value={layer.fill && layer.fill !== 'transparent' ? layer.fill : '#1f3a2e'}
                      onChange={(e) => onUpdateLayer(layer.id, { fill: e.target.value })}
                    />
                  </div>
                </div>

                {onConvertToOutlines && (
                  <button
                    id="ctx-seal-convert-outlines-btn"
                    type="button"
                    className="cnv-vec-action-btn"
                    style={{ marginTop: 10 }}
                    disabled={outliningLayerId === layer.id}
                    onClick={() => onConvertToOutlines(layer.id)}
                    title="Bake circular arc text into editable SVG Bézier paths"
                  >
                    {outliningLayerId === layer.id ? (
                      <Loader2 size={14} className="spin" />
                    ) : (
                      <Spline size={14} />
                    )}
                    <span>
                      {outliningLayerId === layer.id
                        ? 'Outlining Seal…'
                        : 'Convert to Outlines'}
                    </span>
                  </button>
                )}
              </section>
            );
          })()}

          {layer.editableLetterMark && (
            <section className="cnv-si-section" data-testid="ctx-editable-letter-section">
              <div className="cnv-si-sec-head">
                <span>Editable Letter Mark</span>
              </div>
              <div className="cnv-ctx-dim-grid">
                <div>
                  <label className="cnv-si-label" htmlFor="ctx-letter-mark-input">
                    Letter(s)
                  </label>
                  <input
                    id="ctx-letter-mark-input"
                    type="text"
                    maxLength={3}
                    className="cnv-si-input"
                    value={layer.editableLetterMark.letter}
                    onChange={(e) => {
                      const val = e.target.value.toUpperCase().slice(0, 3);
                      const nextConfig = {
                        ...layer.editableLetterMark!,
                        letter: val,
                      };
                      onUpdateLayer(layer.id, {
                        editableLetterMark: nextConfig,
                        customSvg: renderEditableLetterMarkSvg(nextConfig, layer.id),
                      });
                    }}
                  />
                </div>
                <div>
                  <span className="cnv-si-label">Letter Font</span>
                  <button
                    id="ctx-letter-mark-font-btn"
                    type="button"
                    className="cnv-qf-cat-pill"
                    style={{ width: '100%', height: 32, textAlign: 'left', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}
                    onClick={() => setLetterFontMode(true)}
                  >
                    {extractPrimaryFontFamily(layer.editableLetterMark.fontFamily) || 'Playfair Display'}
                  </button>
                </div>
              </div>
            </section>
          )}

          {isMonogramLayer && layer.interlockingMonogram && (
            <section className="cnv-si-section" data-testid="ctx-monogram-letters-section">
              <div className="cnv-si-sec-head">
                <span>Letter Mark Initials</span>
              </div>
              <div className="cnv-ctx-dim-grid">
                <div>
                  <label className="cnv-si-label" htmlFor="ctx-monogram-first">
                    First Letter
                  </label>
                  <input
                    id="ctx-monogram-first"
                    type="text"
                    maxLength={2}
                    className="cnv-si-input"
                    value={layer.interlockingMonogram.firstLetter ?? ''}
                    onChange={(e) => {
                      const val = e.target.value.toUpperCase().slice(0, 2);
                      if (onUpdateInterlockingMonogram) {
                        onUpdateInterlockingMonogram(layer.id, { firstLetter: val });
                      } else {
                        onUpdateLayer(layer.id, {
                          interlockingMonogram: {
                            ...layer.interlockingMonogram!,
                            firstLetter: val,
                          },
                        });
                      }
                    }}
                  />
                </div>
                <div>
                  <label className="cnv-si-label" htmlFor="ctx-monogram-second">
                    Second Letter
                  </label>
                  <input
                    id="ctx-monogram-second"
                    type="text"
                    maxLength={2}
                    className="cnv-si-input"
                    value={layer.interlockingMonogram.secondLetter ?? ''}
                    onChange={(e) => {
                      const val = e.target.value.toUpperCase().slice(0, 2);
                      if (onUpdateInterlockingMonogram) {
                        onUpdateInterlockingMonogram(layer.id, { secondLetter: val });
                      } else {
                        onUpdateLayer(layer.id, {
                          interlockingMonogram: {
                            ...layer.interlockingMonogram!,
                            secondLetter: val,
                          },
                        });
                      }
                    }}
                  />
                </div>
              </div>
              {onConvertToOutlines && (
                <button
                  id="ctx-monogram-convert-outlines-btn"
                  type="button"
                  className="cnv-vec-action-btn"
                  style={{ marginTop: 10 }}
                  disabled={outliningLayerId === layer.id}
                  onClick={() => onConvertToOutlines(layer.id)}
                  title="Convert monogram letters into pure SVG vector paths"
                >
                  {outliningLayerId === layer.id ? (
                    <Loader2 size={14} className="spin" />
                  ) : (
                    <Spline size={14} />
                  )}
                  <span>
                    {outliningLayerId === layer.id ? 'Converting…' : 'Convert to Outlines'}
                  </span>
                </button>
              )}
            </section>
          )}

          {canSimplifySingle && onRunVectorBoolean && (
            <section className="cnv-si-section" data-testid="ctx-vector-simplify-section">
              <div className="cnv-si-sec-head">
                <span>Vector Path</span>
                <span className="cnv-ctx-meta">Paper.js</span>
              </div>
              <button
                id="ctx-boolean-simplify-btn"
                type="button"
                className="cnv-vec-action-btn"
                disabled={Boolean(vectorBooleanBusy)}
                onClick={() => onRunVectorBoolean('simplify')}
                title="Smooth and simplify vector path anchor points"
              >
                {vectorBooleanBusy === 'simplify' ? (
                  <Loader2 size={14} className="spin" />
                ) : (
                  <Wand2 size={14} />
                )}
                <span>Simplify Path</span>
              </button>
            </section>
          )}

          <section className="cnv-si-section" data-testid="ctx-swap-mark-section">
            <div className="cnv-si-sec-head">
              <span>Swap Mark</span>
              <span className="cnv-ctx-meta">
                {marksManifest ? `${marksManifest.marks.length} marks` : 'R2 Library'}
              </span>
            </div>

            <div className="cnv-ctx-search-wrap" style={{ marginBottom: 8 }}>
              <Search size={13} className="cnv-ctx-search-icon" />
              <input
                ref={markSearchInputRef}
                id="ctx-mark-search-input"
                type="search"
                className="cnv-ctx-search-input"
                value={markQuery}
                onChange={(e) => setMarkQuery(e.target.value)}
                placeholder="Search marks (leaf, coffee, rose…)"
                aria-label="Search logo marks"
              />
            </div>

            {!markQuery.trim() && (
              <div className="cnv-qf-cat-pills" role="tablist" aria-label="Logo mark categories">
                {LOGO_MARK_CATEGORIES.map((cat) => (
                  <button
                    key={cat}
                    type="button"
                    role="tab"
                    aria-selected={activeMarkCategory === cat}
                    className={`cnv-qf-cat-pill${activeMarkCategory === cat ? ' active' : ''}`}
                    onClick={() => setActiveMarkCategory(cat)}
                  >
                    {MARK_CATEGORY_SHORT_LABELS[cat]}
                  </button>
                ))}
              </div>
            )}

            {marksLoading && !marksManifest ? (
              <div className="cnv-qf-marks-loading">Loading vector marks…</div>
            ) : (
              <div className="cnv-qf-marks-grid" role="list" aria-label="Vector logo marks">
                {filteredMarks.map((mark) => {
                  const isActive = layer.logoMarkId === mark.id;
                  const isBusy = swappingMarkId === mark.id;
                  return (
                    <button
                      key={mark.id}
                      type="button"
                      role="listitem"
                      className={`cnv-qf-mark-tile${isActive ? ' active' : ''}${isBusy ? ' busy' : ''}`}
                      title={`Use ${mark.name}`}
                      onClick={() => void handlePickMark(mark)}
                    >
                      <span className="cnv-qf-mark-svg-box">
                        <LogoMarkPreview url={mark.url} name={mark.name} />
                      </span>
                      <span className="cnv-qf-mark-name">{mark.name}</span>
                    </button>
                  );
                })}
              </div>
            )}
          </section>
        </div>
      )}
    </aside>
  );
}
