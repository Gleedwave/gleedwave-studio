import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type DragEvent,
  type ReactNode,
} from 'react';
import {
  AlertTriangle,
  Clock,
  Globe,
  Image as ImageIcon,
  Layers,
  Loader2,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import {
  STOCK_PHOTO_CATEGORIES,
  STOCK_PHOTO_DRAG_MIME,
  clearRecentStockPhotos,
  getLicenseBadgeLabel,
  getRecentStockPhotos,
  isCc0OrPublicDomain,
  loadStarterPack,
  matchesOrientation,
  notifyStockPhotoInserted,
  searchOpenversePhotos,
  type StockPhoto,
  type StockPhotoCategory,
  type StockPhotoOrientation,
} from '../lib/stockPhotos';
import './stockPhotoPicker.css';

export type StockPhotoSourceTab = 'starter' | 'openverse' | 'recent';

export interface StockPhotoPickerProps {
  /** Presentation mode: centered modal, right slide-over drawer, or inline embedded panel */
  variant?: 'modal' | 'drawer' | 'embedded';
  /** Controls visibility for modal and drawer variants (ignored for embedded) */
  open?: boolean;
  onClose?: () => void;
  /** Called when the user selects a photo to insert into the active editor */
  onSelectPhoto: (photo: StockPhoto) => void | Promise<void>;
  title?: string;
  subtitle?: string;
  initialTab?: StockPhotoSourceTab;
  /** Enable HTML5 drag-and-drop of photo cards (used by /canvas/edit) */
  draggable?: boolean;
  /** Optional extra controls rendered in the header (e.g. Cut's Pool / V1 / V2 target toggle) */
  headerExtra?: ReactNode;
  /** Whether modal/drawer closes automatically after a successful photo selection (default true) */
  closeOnSelect?: boolean;
}

const ORIENTATION_OPTIONS: { id: StockPhotoOrientation; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'landscape', label: 'Landscape' },
  { id: 'portrait', label: 'Portrait' },
  { id: 'square', label: 'Square' },
];

const OPENVERSE_CATEGORY_QUERIES: Record<StockPhotoCategory, string> = {
  Portraits: 'studio portrait',
  Products: 'minimal product photography',
  Landscapes: 'mountain landscape',
  'Textures & Backgrounds': 'paper concrete texture',
  'Urban/Street': 'urban street architecture',
  'Minimal Studio': 'minimalist interior studio',
  Abstract: 'abstract light geometry',
  'Devices/Desk': 'minimal laptop desk workspace',
};

export function StockPhotoPicker({
  variant = 'modal',
  open = true,
  onClose,
  onSelectPhoto,
  title = 'Stock Photo Library',
  subtitle = 'Curated CC0 Starter Pack & Openverse CC search · 100% client-side',
  initialTab = 'starter',
  draggable = false,
  headerExtra,
  closeOnSelect = true,
}: StockPhotoPickerProps) {
  const [sourceTab, setSourceTab] = useState<StockPhotoSourceTab>(initialTab);
  const [starterPhotos, setStarterPhotos] = useState<StockPhoto[]>([]);
  const [starterLoading, setStarterLoading] = useState(true);
  const [starterFromFallback, setStarterFromFallback] = useState(false);

  const [category, setCategory] = useState<'All' | StockPhotoCategory>('All');
  const [orientation, setOrientation] = useState<StockPhotoOrientation>('all');
  const [cc0Only, setCc0Only] = useState(false);
  const [searchInput, setSearchInput] = useState('');

  // Openverse Live Search state
  const [ovQuery, setOvQuery] = useState('');
  const [ovResults, setOvResults] = useState<StockPhoto[]>([]);
  const [ovLoading, setOvLoading] = useState(false);
  const [ovLoadingMore, setOvLoadingMore] = useState(false);
  const [ovPage, setOvPage] = useState(1);
  const [ovPageCount, setOvPageCount] = useState(0);
  const [ovTotalCount, setOvTotalCount] = useState(0);
  const [ovError, setOvError] = useState<string | null>(null);
  const [ovRateLimited, setOvRateLimited] = useState(false);

  // Recent photos
  const [recentPhotos, setRecentPhotos] = useState<StockPhoto[]>(() =>
    getRecentStockPhotos(),
  );

  // Per-card insertion spinner
  const [insertingId, setInsertingId] = useState<string | null>(null);
  const [insertError, setInsertError] = useState<string | null>(null);

  const abortRef = useRef<AbortController | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const isVisible = variant === 'embedded' ? true : open;

  // Load Starter Pack once when visible
  useEffect(() => {
    if (!isVisible) return;
    let active = true;
    setStarterLoading(true);
    void loadStarterPack().then((res) => {
      if (!active) return;
      setStarterPhotos(res.photos);
      setStarterFromFallback(res.fromFallback);
      setStarterLoading(false);
    });
    setRecentPhotos(getRecentStockPhotos());
    return () => {
      active = false;
    };
  }, [isVisible]);

  // Close on Escape for modal/drawer
  useEffect(() => {
    if (variant === 'embedded' || !open || !onClose) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [variant, open, onClose]);

  // 400ms debounced Openverse Live Search with AbortController
  useEffect(() => {
    if (!isVisible || sourceTab !== 'openverse') return;
    const trimmed = searchInput.trim();
    if (!trimmed) {
      abortRef.current?.abort();
      setOvQuery('');
      setOvResults([]);
      setOvTotalCount(0);
      setOvPage(1);
      setOvPageCount(0);
      setOvError(null);
      setOvRateLimited(false);
      setOvLoading(false);
      return;
    }

    const timer = window.setTimeout(() => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      setOvQuery(trimmed);
      setOvLoading(true);
      setOvError(null);
      setOvRateLimited(false);
      setOvPage(1);

      void searchOpenversePhotos({
        query: trimmed,
        page: 1,
        pageSize: 20,
        cc0Only,
        signal: controller.signal,
      })
        .then((res) => {
          if (controller.signal.aborted) return;
          setOvResults(res.items);
          setOvTotalCount(res.totalCount);
          setOvPageCount(res.pageCount);
          setOvRateLimited(res.rateLimited);
          setOvError(res.error ?? null);
          setOvLoading(false);
        })
        .catch((err) => {
          if (err instanceof DOMException && err.name === 'AbortError') return;
          setOvLoading(false);
          setOvError('Search interrupted. Browse the Starter Pack or try again.');
        });
    }, 400);

    return () => {
      window.clearTimeout(timer);
    };
  }, [isVisible, sourceTab, searchInput, cc0Only]);

  // Abort inflight Openverse request on unmount
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const handleLoadMoreOpenverse = useCallback(async () => {
    if (!ovQuery || ovLoadingMore || ovPage >= ovPageCount) return;
    const nextPage = ovPage + 1;
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setOvLoadingMore(true);

    try {
      const res = await searchOpenversePhotos({
        query: ovQuery,
        page: nextPage,
        pageSize: 20,
        cc0Only,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      if (res.error) {
        setOvRateLimited(res.rateLimited);
        setOvError(res.error);
      } else {
        setOvResults((prev) => {
          const seen = new Set(prev.map((p) => p.id));
          const merged = [...prev];
          for (const item of res.items) {
            if (!seen.has(item.id)) {
              seen.add(item.id);
              merged.push(item);
            }
          }
          return merged;
        });
        setOvPage(nextPage);
        setOvPageCount(res.pageCount);
      }
    } catch (err) {
      if (!(err instanceof DOMException && err.name === 'AbortError')) {
        setOvError('Could not load more results.');
      }
    } finally {
      if (!controller.signal.aborted) {
        setOvLoadingMore(false);
      }
    }
  }, [ovQuery, ovLoadingMore, ovPage, ovPageCount, cc0Only]);

  const displayedPhotos = useMemo(() => {
    const q = searchInput.trim().toLowerCase();
    let list: StockPhoto[] =
      sourceTab === 'starter'
        ? starterPhotos
        : sourceTab === 'openverse'
          ? ovResults
          : recentPhotos;

    if (sourceTab === 'starter' && category !== 'All') {
      list = list.filter((p) => p.category === category);
    }

    if (sourceTab !== 'openverse' && q) {
      list = list.filter(
        (p) =>
          p.title.toLowerCase().includes(q) ||
          (p.category && p.category.toLowerCase().includes(q)) ||
          p.creator.toLowerCase().includes(q),
      );
    }

    if (orientation !== 'all') {
      list = list.filter((p) => matchesOrientation(p, orientation));
    }

    if (cc0Only) {
      list = list.filter((p) => isCc0OrPublicDomain(p.license));
    }

    return list;
  }, [
    sourceTab,
    starterPhotos,
    ovResults,
    recentPhotos,
    category,
    searchInput,
    orientation,
    cc0Only,
  ]);

  const handleSelect = useCallback(
    async (photo: StockPhoto) => {
      if (insertingId) return;
      setInsertingId(photo.id);
      setInsertError(null);
      try {
        await onSelectPhoto(photo);
        notifyStockPhotoInserted(photo);
        setRecentPhotos(getRecentStockPhotos());
        if (variant !== 'embedded' && closeOnSelect && onClose) {
          onClose();
        }
      } catch (err) {
        setInsertError(
          err instanceof Error
            ? err.message
            : 'Could not insert this photo. Please try another.',
        );
      } finally {
        setInsertingId(null);
      }
    },
    [insertingId, onSelectPhoto, variant, closeOnSelect, onClose],
  );

  const handleDragStart = (e: DragEvent<HTMLButtonElement>, photo: StockPhoto) => {
    if (!draggable) return;
    e.dataTransfer.setData(STOCK_PHOTO_DRAG_MIME, JSON.stringify(photo));
    e.dataTransfer.effectAllowed = 'copy';
  };

  if (!isVisible) return null;

  const isEmbedded = variant === 'embedded';

  const content = (
    <div
      id="stock-photo-picker"
      className={`spp-surface spp-${variant}`}
      role={isEmbedded ? 'region' : 'dialog'}
      aria-modal={isEmbedded ? undefined : true}
      aria-label={title}
      onClick={(e) => e.stopPropagation()}
    >
      {/* Header */}
      {!isEmbedded ? (
        <div className="spp-header">
          <div className="spp-title-group">
            <span className="spp-title-icon" aria-hidden="true">
              <ImageIcon size={16} />
            </span>
            <div className="spp-title-copy">
              <h2 className="spp-title">{title}</h2>
              <span className="spp-subtitle">{subtitle}</span>
            </div>
          </div>

          <div className="spp-header-right">
            {headerExtra}
            {onClose && (
              <button
                id="stock-photo-picker-close"
                type="button"
                className="spp-close-btn"
                onClick={onClose}
                aria-label="Close Stock Photo Library"
              >
                <X size={15} />
              </button>
            )}
          </div>
        </div>
      ) : (
        headerExtra && <div className="spp-header">{headerExtra}</div>
      )}

      {/* Controls: Source Tabs + Search + Filters */}
      <div className="spp-controls">
        <div className="spp-tabs-row">
          <div className="spp-source-tabs" role="tablist" aria-label="Photo sources">
            <button
              id="spp-tab-starter"
              type="button"
              role="tab"
              aria-selected={sourceTab === 'starter'}
              className={`spp-source-tab ${sourceTab === 'starter' ? 'active' : ''}`}
              onClick={() => {
                if (sourceTab === 'openverse') setSearchInput('');
                setSourceTab('starter');
              }}
            >
              <Sparkles size={12} />
              <span>{isEmbedded ? 'Starter' : 'Starter Pack'}</span>
            </button>
            <button
              id="spp-tab-openverse"
              type="button"
              role="tab"
              aria-selected={sourceTab === 'openverse'}
              className={`spp-source-tab ${sourceTab === 'openverse' ? 'active' : ''}`}
              onClick={() => {
                setSourceTab('openverse');
                window.setTimeout(() => searchInputRef.current?.focus(), 30);
              }}
            >
              <Globe size={12} />
              <span>{isEmbedded ? 'Openverse' : 'Search Openverse (CC0/CC)'}</span>
            </button>
            <button
              id="spp-tab-recent"
              type="button"
              role="tab"
              aria-selected={sourceTab === 'recent'}
              className={`spp-source-tab ${sourceTab === 'recent' ? 'active' : ''}`}
              onClick={() => {
                setRecentPhotos(getRecentStockPhotos());
                setSourceTab('recent');
              }}
            >
              <Clock size={12} />
              <span>Recent</span>
              {recentPhotos.length > 0 && (
                <span className="spp-tab-count">{recentPhotos.length}</span>
              )}
            </button>
          </div>

          {sourceTab === 'recent' && recentPhotos.length > 0 && (
            <button
              type="button"
              className="spp-pill"
              onClick={() => {
                clearRecentStockPhotos();
                setRecentPhotos([]);
              }}
              title="Clear recent photos"
            >
              <Trash2 size={11} style={{ marginRight: 4, verticalAlign: -1 }} />
              Clear
            </button>
          )}
        </div>

        {/* Search input */}
        <div className="spp-search-row">
          <div className="spp-search-box">
            <Search size={14} className="spp-search-icon" />
            <input
              ref={searchInputRef}
              id="spp-search-input"
              type="text"
              className="spp-search-input"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={
                sourceTab === 'openverse'
                  ? 'Search millions of CC0 & CC photos on Openverse…'
                  : 'Filter starter photos by title or category…'
              }
              aria-label="Search stock photos"
            />
            {searchInput && (
              <button
                type="button"
                className="spp-search-clear"
                onClick={() => setSearchInput('')}
                aria-label="Clear search"
              >
                <X size={13} />
              </button>
            )}
          </div>
        </div>

        {/* Orientation + License filter row */}
        <div className="spp-filter-row">
          <div className="spp-orient-group" role="group" aria-label="Orientation filter">
            {ORIENTATION_OPTIONS.map((opt) => (
              <button
                key={opt.id}
                id={`spp-orient-${opt.id}`}
                type="button"
                className={`spp-pill ${orientation === opt.id ? 'active' : ''}`}
                onClick={() => setOrientation(opt.id)}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <button
            id="spp-license-cc0-toggle"
            type="button"
            className={`spp-license-toggle ${cc0Only ? 'active' : ''}`}
            aria-pressed={cc0Only}
            onClick={() => setCc0Only((v) => !v)}
            title="Toggle between CC0 / Public Domain only vs. All commercial Creative Commons licenses"
          >
            <ShieldCheck size={12} />
            <span>{cc0Only ? 'CC0 / Public Domain' : 'All Commercial CC'}</span>
          </button>
        </div>

        {/* Category filter pills */}
        {sourceTab !== 'recent' && (
          <div className="spp-cat-strip" role="group" aria-label="Category filter">
            {sourceTab === 'starter' && (
              <button
                type="button"
                className={`spp-pill ${category === 'All' ? 'active' : ''}`}
                onClick={() => setCategory('All')}
              >
                All
              </button>
            )}
            {STOCK_PHOTO_CATEGORIES.map((cat) => {
              const active =
                sourceTab === 'starter'
                  ? category === cat
                  : searchInput.trim().toLowerCase() ===
                    OPENVERSE_CATEGORY_QUERIES[cat].toLowerCase();
              return (
                <button
                  key={cat}
                  type="button"
                  className={`spp-pill ${active ? 'active' : ''}`}
                  onClick={() => {
                    if (sourceTab === 'starter') {
                      setCategory(cat);
                    } else {
                      setSearchInput(OPENVERSE_CATEGORY_QUERIES[cat]);
                    }
                  }}
                >
                  {cat}
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Scrollable Masonry Gallery */}
      <div className="spp-body">
        {insertError && (
          <div className="spp-banner" role="alert">
            <span>{insertError}</span>
            <button
              type="button"
              className="spp-pill"
              onClick={() => setInsertError(null)}
            >
              Dismiss
            </button>
          </div>
        )}

        {sourceTab === 'openverse' && ovError && (
          <div className="spp-banner" role="status">
            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
              <AlertTriangle size={14} style={{ flexShrink: 0 }} />
              {ovError}
            </span>
            <div className="spp-banner-actions">
              <button
                type="button"
                className="btn btn-sm"
                onClick={() => {
                  setSearchInput('');
                  setSourceTab('starter');
                }}
              >
                Browse Starter Pack
              </button>
            </div>
          </div>
        )}

        {sourceTab === 'starter' && starterFromFallback && (
          <div className="spp-banner info" role="status">
            <span>
              Using bundled offline Starter Pack (CC0 / PDM). Live R2 catalog activates automatically once uploaded.
            </span>
          </div>
        )}

        {sourceTab === 'starter' && starterLoading ? (
          <div className="spp-empty">
            <Loader2 size={22} className="spin" />
            <strong>Loading Starter Pack…</strong>
          </div>
        ) : sourceTab === 'openverse' && ovLoading ? (
          <div className="spp-empty">
            <Loader2 size={22} className="spin" />
            <strong>Searching Openverse…</strong>
            <p>Fetching CC0, Public Domain, CC BY, and CC BY-SA photography.</p>
          </div>
        ) : sourceTab === 'openverse' && !searchInput.trim() ? (
          <div className="spp-empty">
            <Globe size={24} />
            <strong>Search Openverse Live Catalog</strong>
            <p>
              Type a keyword above or click a category pill to search open-licensed
              photos with zero API keys.
            </p>
          </div>
        ) : displayedPhotos.length === 0 ? (
          <div className="spp-empty">
            <Layers size={22} />
            <strong>
              {sourceTab === 'recent'
                ? 'No recent photos yet'
                : ovRateLimited
                  ? 'Openverse search temporarily rate-limited'
                  : 'No matching photos'}
            </strong>
            <p>
              {sourceTab === 'recent'
                ? 'Photos you insert from the Starter Pack or Openverse appear here for quick reuse.'
                : ovRateLimited
                  ? 'Switch to the curated Starter Pack tab for instant offline-ready CC0 images.'
                  : 'Try another keyword, orientation, or switch license filters.'}
            </p>
            {sourceTab !== 'starter' && (
              <button
                type="button"
                className="btn btn-sm btn-accent"
                onClick={() => setSourceTab('starter')}
              >
                Open Starter Pack
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="spp-masonry" data-testid="stock-photo-grid">
              {displayedPhotos.map((photo) => {
                const badge = getLicenseBadgeLabel(photo.license);
                const isFreeNoCredit = isCc0OrPublicDomain(photo.license);
                const isBusy = insertingId === photo.id;
                return (
                  <button
                    key={photo.id}
                    type="button"
                    className="spp-card"
                    data-photo-id={photo.id}
                    data-photo-license={photo.license}
                    draggable={draggable}
                    onDragStart={(e) => handleDragStart(e, photo)}
                    disabled={insertingId !== null}
                    onClick={() => void handleSelect(photo)}
                    title={`${photo.title} · ${photo.width}×${photo.height} · ${badge} · Click to insert${draggable ? ' or drag onto canvas' : ''}`}
                  >
                    <div
                      className="spp-thumb-wrap"
                      style={{
                        aspectRatio: `${Math.max(1, photo.width)} / ${Math.max(1, photo.height)}`,
                      }}
                    >
                      <img
                        className="spp-thumb-img"
                        src={photo.thumbUrl}
                        alt={photo.title}
                        loading="lazy"
                        decoding="async"
                        crossOrigin="anonymous"
                      />
                      <span
                        className={`spp-license-badge ${isFreeNoCredit ? 'cc0' : 'by'}`}
                      >
                        {badge}
                      </span>
                      <div className="spp-card-overlay">
                        <span className="spp-card-title">{photo.title}</span>
                        <span className="spp-card-meta">
                          {photo.creator} · {photo.width}×{photo.height}
                        </span>
                      </div>
                      {isBusy && (
                        <div className="spp-card-loading">
                          <Loader2 size={18} className="spin" />
                        </div>
                      )}
                    </div>
                  </button>
                );
              })}
            </div>

            {sourceTab === 'openverse' && ovPage < ovPageCount && !ovRateLimited && (
              <div className="spp-load-more-wrap">
                <button
                  type="button"
                  className="btn btn-sm"
                  disabled={ovLoadingMore}
                  onClick={() => void handleLoadMoreOpenverse()}
                >
                  {ovLoadingMore ? (
                    <>
                      <Loader2 size={13} className="spin" /> Loading…
                    </>
                  ) : (
                    `Load more (${ovResults.length} of ${ovTotalCount.toLocaleString()})`
                  )}
                </button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Footer status */}
      <div className="spp-footer-bar">
        <span>
          {displayedPhotos.length} photo{displayedPhotos.length === 1 ? '' : 's'}
          {sourceTab === 'openverse' && ovTotalCount > displayedPhotos.length
            ? ` of ${ovTotalCount.toLocaleString()}`
            : ''}
        </span>
        <span>
          {draggable
            ? 'Click or drag onto canvas · CORS/COEP safe'
            : 'Click any photo to insert · CORS/COEP safe'}
        </span>
      </div>
    </div>
  );

  if (isEmbedded) {
    return content;
  }

  return (
    <div
      className={`spp-backdrop ${variant === 'drawer' ? 'spp-drawer-backdrop' : ''}`}
      onClick={() => onClose?.()}
    >
      {content}
    </div>
  );
}

export default StockPhotoPicker;
