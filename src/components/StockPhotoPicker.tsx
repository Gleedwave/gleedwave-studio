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
  Camera,
  Globe,
  Image as ImageIcon,
  Layers,
  Loader2,
  Search,
  ShieldCheck,
  Sparkles,
  X,
} from 'lucide-react';
import {
  STOCK_PHOTO_CATEGORIES,
  STOCK_PHOTO_DRAG_MIME,
  getLicenseBadgeLabel,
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

export type StockPhotoSourceTab = 'starter' | 'openverse' | 'hd-stock';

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
  /** Enable HTML5 drag-and-drop of photo cards (used by /design/edit) */
  draggable?: boolean;
  /** Optional extra controls rendered in the header (e.g. Cut's Pool / V1 / V2 target toggle) */
  headerExtra?: ReactNode;
  /** Whether modal/drawer closes automatically after a successful photo selection (default true) */
  closeOnSelect?: boolean;
}

const STARTER_PAGE_SIZE = 12;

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
  subtitle = 'Starter Pack · Openverse · HD Stock',
  initialTab = 'starter',
  draggable = false,
  headerExtra,
  closeOnSelect = true,
}: StockPhotoPickerProps) {
  const [sourceTab, setSourceTab] = useState<StockPhotoSourceTab>(initialTab);
  const [starterPhotos, setStarterPhotos] = useState<StockPhoto[]>([]);
  const [starterLoading, setStarterLoading] = useState(true);
  const [starterFromFallback, setStarterFromFallback] = useState(false);
  const [starterVisibleCount, setStarterVisibleCount] = useState(STARTER_PAGE_SIZE);

  const [category, setCategory] = useState<'All' | StockPhotoCategory>('All');
  const [orientation, setOrientation] = useState<StockPhotoOrientation>('all');
  const [cc0Only, setCc0Only] = useState(false);
  const [searchInput, setSearchInput] = useState('');
  const [debouncedLocalQuery, setDebouncedLocalQuery] = useState('');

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

  // Debounce local Starter Pack filtering
  useEffect(() => {
    const trimmed = searchInput.trim();
    if (!trimmed) {
      setDebouncedLocalQuery('');
      return;
    }
    const timer = window.setTimeout(() => {
      setDebouncedLocalQuery(trimmed);
    }, 220);
    return () => {
      window.clearTimeout(timer);
    };
  }, [searchInput]);

  // Reset Starter Pack pagination when filters change
  useEffect(() => {
    setStarterVisibleCount(STARTER_PAGE_SIZE);
  }, [category, orientation, cc0Only, debouncedLocalQuery, sourceTab]);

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
    if (sourceTab === 'hd-stock') {
      return [];
    }

    const q = debouncedLocalQuery.toLowerCase();
    let list: StockPhoto[] = sourceTab === 'starter' ? starterPhotos : ovResults;

    if (sourceTab === 'starter' && category !== 'All') {
      list = list.filter((p) => p.category === category);
    }

    if (sourceTab === 'starter' && q) {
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
    category,
    debouncedLocalQuery,
    orientation,
    cc0Only,
  ]);

  const visiblePhotos = useMemo(() => {
    if (sourceTab === 'starter') {
      return displayedPhotos.slice(0, starterVisibleCount);
    }
    return displayedPhotos;
  }, [sourceTab, displayedPhotos, starterVisibleCount]);

  const canLoadMoreStarter =
    sourceTab === 'starter' && visiblePhotos.length < displayedPhotos.length;
  const canLoadMoreOpenverse =
    sourceTab === 'openverse' && ovPage < ovPageCount && !ovRateLimited;

  const handleSelect = useCallback(
    async (photo: StockPhoto) => {
      if (insertingId) return;
      setInsertingId(photo.id);
      setInsertError(null);
      try {
        await onSelectPhoto(photo);
        notifyStockPhotoInserted(photo);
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

      {/* Controls: 3 Source Tabs + Debounced Search + Provider Attribution + Filters */}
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
              <span>Openverse</span>
            </button>
            <button
              id="spp-tab-hd-stock"
              type="button"
              role="tab"
              aria-selected={sourceTab === 'hd-stock'}
              className={`spp-source-tab ${sourceTab === 'hd-stock' ? 'active' : ''}`}
              onClick={() => {
                abortRef.current?.abort();
                setSourceTab('hd-stock');
              }}
            >
              <Camera size={12} />
              <span>HD Stock</span>
            </button>
          </div>
        </div>

        {/* Debounced Search Input */}
        <div className="spp-search-row">
          <div className="spp-search-box">
            <Search size={14} className="spp-search-icon" aria-hidden="true" />
            <input
              ref={searchInputRef}
              id="spp-search-input"
              type="text"
              className="spp-search-input"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Search free high-res photos..."
              aria-label="Search free high-res photos"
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

        {/* Subtle attribution line under the search bar when 3rd tab is active */}
        {sourceTab === 'hd-stock' && (
          <div className="spp-provider-attr" data-testid="spp-hd-attribution">
            <span className="spp-provider-dot" aria-hidden="true" />
            <span>Curated HD Stock · Provider attribution slot (Pexels HD ready)</span>
          </div>
        )}

        {/* Orientation + License filter row (active for Starter Pack & Openverse) */}
        {sourceTab !== 'hd-stock' && (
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
        )}

        {/* Category filter pills */}
        {sourceTab !== 'hd-stock' && (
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

      {/* Scrollable 3-Column Photo Grid */}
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

        {sourceTab === 'hd-stock' ? (
          <div className="spp-coming-soon" data-testid="spp-hd-empty-state">
            <div className="spp-coming-soon-badge">
              <Camera size={12} />
              <span>Coming Soon</span>
            </div>
            <strong>HD Stock (Pexels HD)</strong>
            <p>
              High-resolution photography search is layout-ready and will activate
              here once the provider API is wired in.
            </p>
            <div className="spp-coming-soon-preview" aria-hidden="true">
              <div className="spp-preview-tile">
                <span className="spp-preview-dims">4000 × 2667</span>
              </div>
              <div className="spp-preview-tile">
                <span className="spp-preview-dims">3840 × 2160</span>
              </div>
              <div className="spp-preview-tile">
                <span className="spp-preview-dims">3000 × 2000</span>
              </div>
            </div>
            <div className="spp-coming-soon-actions">
              <button
                type="button"
                className="spp-action-btn primary"
                onClick={() => setSourceTab('starter')}
              >
                Browse Starter Pack
              </button>
              <button
                type="button"
                className="spp-action-btn"
                onClick={() => {
                  setSourceTab('openverse');
                  window.setTimeout(() => searchInputRef.current?.focus(), 30);
                }}
              >
                Search Openverse
              </button>
            </div>
          </div>
        ) : sourceTab === 'starter' && starterLoading ? (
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
        ) : visiblePhotos.length === 0 ? (
          <div className="spp-empty">
            <Layers size={22} />
            <strong>
              {ovRateLimited
                ? 'Openverse search temporarily rate-limited'
                : 'No matching photos'}
            </strong>
            <p>
              {ovRateLimited
                ? 'Switch to the curated Starter Pack tab for instant offline-ready CC0 images.'
                : 'Try another keyword, orientation, or switch license filters.'}
            </p>
            {sourceTab !== 'starter' && (
              <button
                type="button"
                className="spp-action-btn primary"
                onClick={() => setSourceTab('starter')}
              >
                Open Starter Pack
              </button>
            )}
          </div>
        ) : (
          <>
            <div className="spp-photo-grid" data-testid="stock-photo-grid">
              {visiblePhotos.map((photo) => {
                const badge = getLicenseBadgeLabel(photo.license);
                const isFreeNoCredit = isCc0OrPublicDomain(photo.license);
                const isBusy = insertingId === photo.id;
                const dimensionsLabel = `${photo.width} × ${photo.height}`;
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
                    title={`${photo.title} · ${dimensionsLabel} · ${badge} · Click to insert${draggable ? ' or drag onto canvas' : ''}`}
                  >
                    <div className="spp-thumb-wrap">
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
                        <span className="spp-card-dims">{dimensionsLabel}</span>
                        <span className="spp-card-credit">{photo.creator}</span>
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

            {canLoadMoreStarter && (
              <div className="spp-load-more-wrap">
                <button
                  id="spp-load-more-btn"
                  type="button"
                  className="spp-load-more-btn"
                  onClick={() =>
                    setStarterVisibleCount((count) => count + STARTER_PAGE_SIZE)
                  }
                >
                  Load more ({visiblePhotos.length} of {displayedPhotos.length})
                </button>
              </div>
            )}

            {canLoadMoreOpenverse && (
              <div className="spp-load-more-wrap">
                <button
                  id="spp-load-more-btn"
                  type="button"
                  className="spp-load-more-btn"
                  disabled={ovLoadingMore}
                  onClick={() => void handleLoadMoreOpenverse()}
                >
                  {ovLoadingMore ? (
                    <>
                      <Loader2 size={14} className="spin" /> Loading more photos…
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
          {sourceTab === 'hd-stock'
            ? 'HD Stock · Ready for API'
            : `${visiblePhotos.length} photo${visiblePhotos.length === 1 ? '' : 's'}${
                sourceTab === 'openverse' && ovTotalCount > visiblePhotos.length
                  ? ` of ${ovTotalCount.toLocaleString()}`
                  : sourceTab === 'starter' && displayedPhotos.length > visiblePhotos.length
                    ? ` of ${displayedPhotos.length}`
                    : ''
              }`}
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
