import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Check,
  ChevronDown,
  Clock,
  Globe,
  Search,
  Sparkles,
  Trash2,
  Type,
  Upload,
} from 'lucide-react';
import {
  TOTAL_GOOGLE_FONTS_COUNT,
  type GoogleFontCategory,
  type GoogleFontItem,
  extractFontDisplayName,
  getRecentFonts,
  loadGoogleFontCoepSafe,
  lookupGoogleFont,
  recordRecentFont,
  searchGoogleFonts,
} from '../lib/googleFonts';
import {
  FONT_SCRIPT_FILTERS,
  SCRIPT_LABELS,
  type CustomFontRecord,
  type FontScriptFilter,
  type MultilingualFontEntry,
  type MultilingualScript,
  deleteCustomFont,
  fetchMultilingualFontsIndex,
  getCachedCustomFonts,
  getMultilingualFonts,
  hydrateCustomFonts,
  listCustomFonts,
  lookupMultilingualFont,
  saveCustomFont,
  subscribeCustomFonts,
} from '../lib/multilingualFonts';

export interface FontSelectionMeta {
  rtl?: boolean;
  script?: FontScriptFilter;
  isCustom?: boolean;
}

interface FontPickerProps {
  id?: string;
  value: string;
  onChange: (
    cssFontFamily: string,
    displayName: string,
    meta?: FontSelectionMeta,
  ) => void;
  brandFonts?: { heading?: string; body?: string };
  compact?: boolean;
  align?: 'left' | 'right';
  ariaLabel?: string;
}

const CATEGORY_TABS: { id: GoogleFontCategory | 'all'; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'sans-serif', label: 'Sans' },
  { id: 'serif', label: 'Serif' },
  { id: 'display', label: 'Display' },
  { id: 'handwriting', label: 'Script' },
  { id: 'monospace', label: 'Mono' },
];

const MULTILINGUAL_SCRIPTS = new Set<string>([
  'burmese',
  'chinese',
  'japanese',
  'korean',
  'hindi',
  'arabic',
]);

function isMultilingualScript(s: FontScriptFilter): s is MultilingualScript {
  return MULTILINGUAL_SCRIPTS.has(s);
}

function formatBytesShort(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function FontPicker({
  id,
  value,
  onChange,
  brandFonts,
  compact = false,
  align = 'left',
  ariaLabel = 'Choose font family',
}: FontPickerProps) {
  const anchorRef = useRef<HTMLDivElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const uploadInputRef = useRef<HTMLInputElement | null>(null);

  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [scriptFilter, setScriptFilter] = useState<FontScriptFilter>('all');
  const [category, setCategory] = useState<GoogleFontCategory | 'all'>('all');
  const [visibleLimit, setVisibleLimit] = useState(48);
  const [recentNames, setRecentNames] = useState<string[]>(() => getRecentFonts());
  const [multilingualFonts, setMultilingualFonts] = useState<MultilingualFontEntry[]>(() =>
    getMultilingualFonts(),
  );
  const [customFonts, setCustomFonts] = useState<CustomFontRecord[]>(() =>
    getCachedCustomFonts(),
  );
  const [uploadBusy, setUploadBusy] = useState(false);
  const [uploadStatus, setUploadStatus] = useState<string | null>(null);
  const [popoverStyle, setPopoverStyle] = useState<{
    top: number;
    left: number;
    isDark: boolean;
  }>({ top: 0, left: 0, isDark: false });

  const currentDisplayName = extractFontDisplayName(value);

  // Hydrate persisted IndexedDB custom fonts once and listen for cross-picker updates
  useEffect(() => {
    let active = true;
    void hydrateCustomFonts().then((list) => {
      if (active) setCustomFonts(list);
    });
    const unsub = subscribeCustomFonts(() => {
      void listCustomFonts().then((list) => {
        if (active) setCustomFonts(list);
      });
    });
    return () => {
      active = false;
      unsub();
    };
  }, []);

  // Ensure currently selected font is loaded lazily on mount/change
  useEffect(() => {
    if (value) void loadGoogleFontCoepSafe(value);
  }, [value]);

  // Lazily fetch multilingual catalog metadata JSON from R2 when popover opens
  useEffect(() => {
    if (!open) return;
    let active = true;
    void fetchMultilingualFontsIndex().then((entries) => {
      if (active) setMultilingualFonts(entries);
    });
    return () => {
      active = false;
    };
  }, [open]);

  const computePopoverPos = useCallback(() => {
    const el = anchorRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const popW = 328;
    const popH = 440;
    const margin = 10;

    let left = align === 'right' ? rect.right - popW : rect.left;
    left = Math.max(margin, Math.min(window.innerWidth - popW - margin, left));

    let top = rect.bottom + 6;
    if (top + popH > window.innerHeight - margin && rect.top - popH - 6 > margin) {
      top = rect.top - popH - 6;
    } else if (top + popH > window.innerHeight - margin) {
      top = Math.max(margin, window.innerHeight - popH - margin);
    }

    const isDark =
      document.documentElement.dataset.theme === 'dark' ||
      Boolean(el.closest('.cut-dark, .photo-ws.dark, .web-ws.dark'));

    setPopoverStyle({ top, left, isDark });
  }, [align]);

  // Reposition on window resize/scroll while open
  useEffect(() => {
    if (!open) return;
    const onResize = () => computePopoverPos();
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (
        anchorRef.current &&
        !anchorRef.current.contains(target) &&
        (!popoverRef.current || !popoverRef.current.contains(target))
      ) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('resize', onResize);
    window.addEventListener('scroll', onResize, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('resize', onResize);
      window.removeEventListener('scroll', onResize, true);
    };
  }, [open, computePopoverPos]);

  const { items: googleItems, totalMatches: googleTotalMatches } = useMemo(
    () => searchGoogleFonts({ query, category, limit: visibleLimit }),
    [query, category, visibleLimit],
  );

  const filteredMultilingual = useMemo(() => {
    const q = query.trim().toLowerCase();
    return multilingualFonts.filter((entry) => {
      if (isMultilingualScript(scriptFilter) && entry.script !== scriptFilter) {
        return false;
      }
      if (scriptFilter === 'latin' || scriptFilter === 'my-fonts') {
        return false;
      }
      if (category !== 'all' && entry.category !== category) {
        return false;
      }
      if (!q) return true;
      return (
        entry.family.toLowerCase().includes(q) ||
        entry.script.toLowerCase().includes(q) ||
        SCRIPT_LABELS[entry.script].toLowerCase().includes(q) ||
        entry.sample.includes(q)
      );
    });
  }, [multilingualFonts, scriptFilter, category, query]);

  const filteredCustomFonts = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return customFonts;
    return customFonts.filter(
      (f) =>
        f.family.toLowerCase().includes(q) || f.fileName.toLowerCase().includes(q),
    );
  }, [customFonts, query]);

  const totalVisibleMatches = useMemo(() => {
    if (scriptFilter === 'my-fonts') return filteredCustomFonts.length;
    if (isMultilingualScript(scriptFilter)) return filteredMultilingual.length;
    if (scriptFilter === 'latin') return googleTotalMatches;
    return googleTotalMatches + filteredMultilingual.length + filteredCustomFonts.length;
  }, [
    scriptFilter,
    filteredCustomFonts.length,
    filteredMultilingual.length,
    googleTotalMatches,
  ]);

  const brandFontItems = useMemo(() => {
    const list: { role: string; item: GoogleFontItem }[] = [];
    if (brandFonts?.heading) {
      const f = lookupGoogleFont(brandFonts.heading);
      if (f) list.push({ role: 'Heading', item: f });
    }
    if (brandFonts?.body) {
      const f = lookupGoogleFont(brandFonts.body);
      if (f && f.family !== list[0]?.item.family) {
        list.push({ role: 'Body', item: f });
      }
    }
    return list;
  }, [brandFonts]);

  const recentItems = useMemo(() => {
    if (query.trim()) return [];
    const out: { family: string; cssFamily: string; meta: string; rtl?: boolean }[] = [];
    for (const name of recentNames) {
      const multi = lookupMultilingualFont(name);
      if (multi) {
        out.push({
          family: multi.family,
          cssFamily: multi.cssFamily,
          meta: SCRIPT_LABELS[multi.script],
          rtl: multi.rtl,
        });
        continue;
      }
      const custom = customFonts.find(
        (c) => c.family.toLowerCase() === name.toLowerCase(),
      );
      if (custom) {
        out.push({
          family: custom.family,
          cssFamily: custom.cssFamily,
          meta: 'My Font',
        });
        continue;
      }
      const gf = lookupGoogleFont(name);
      if (gf) {
        out.push({
          family: gf.family,
          cssFamily: gf.cssFamily,
          meta: gf.category,
        });
      }
    }
    return out.slice(0, 6);
  }, [recentNames, query, customFonts]);

  const handleSelectGoogleFont = (item: GoogleFontItem) => {
    void loadGoogleFontCoepSafe(item.family);
    recordRecentFont(item.family);
    setRecentNames(getRecentFonts());
    onChange(item.cssFamily, item.family, { script: 'latin', rtl: false });
    setOpen(false);
  };

  const handleSelectMultilingualFont = (entry: MultilingualFontEntry) => {
    // Lazy-load ONLY on selection via COEP-safe FontFace fetch
    void loadGoogleFontCoepSafe(entry.family, 400);
    recordRecentFont(entry.family);
    setRecentNames(getRecentFonts());
    onChange(entry.cssFamily, entry.family, {
      script: entry.script,
      rtl: entry.rtl,
    });
    setOpen(false);
  };

  const handleSelectCustomFont = (rec: CustomFontRecord) => {
    void loadGoogleFontCoepSafe(rec.family);
    recordRecentFont(rec.family);
    setRecentNames(getRecentFonts());
    onChange(rec.cssFamily, rec.family, { script: 'my-fonts', isCustom: true });
    setOpen(false);
  };

  const handleUploadFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploadBusy(true);
    setUploadStatus(null);
    let lastAdded: CustomFontRecord | null = null;
    try {
      for (const file of Array.from(files)) {
        lastAdded = await saveCustomFont(file);
      }
      const updated = await listCustomFonts();
      setCustomFonts(updated);
      if (lastAdded) {
        recordRecentFont(lastAdded.family);
        setRecentNames(getRecentFonts());
        setScriptFilter('my-fonts');
        onChange(lastAdded.cssFamily, lastAdded.family, {
          script: 'my-fonts',
          isCustom: true,
        });
        setUploadStatus(`Added "${lastAdded.family}" to My Fonts`);
      }
    } catch (err) {
      setUploadStatus(
        err instanceof Error ? err.message : 'Failed to import font file.',
      );
    } finally {
      setUploadBusy(false);
      if (uploadInputRef.current) uploadInputRef.current.value = '';
    }
  };

  const handleDeleteCustomFont = async (
    e: React.MouseEvent,
    rec: CustomFontRecord,
  ) => {
    e.stopPropagation();
    await deleteCustomFont(rec.id);
    setCustomFonts(await listCustomFonts());
    setUploadStatus(`Removed "${rec.family}"`);
  };

  const showCategoryStrip = scriptFilter !== 'my-fonts';
  const showMultilingualGroup =
    isMultilingualScript(scriptFilter) ||
    (scriptFilter === 'all' && filteredMultilingual.length > 0);
  const showGoogleCatalog = scriptFilter === 'all' || scriptFilter === 'latin';
  const showCustomGroup =
    scriptFilter === 'my-fonts' ||
    (scriptFilter === 'all' && filteredCustomFonts.length > 0);

  const popoverNode =
    open && typeof document !== 'undefined'
      ? createPortal(
          <div
            ref={popoverRef}
            className={`gf-picker-popover gf-picker-portal ${popoverStyle.isDark ? 'is-dark' : ''}`}
            style={{
              position: 'fixed',
              top: popoverStyle.top,
              left: popoverStyle.left,
            }}
            role="dialog"
            aria-label="Multilingual & Google Fonts Picker"
            onClick={(e) => e.stopPropagation()}
          >
            {/* Search Bar */}
            <div className="gf-picker-search-wrap">
              <Search size={13} className="gf-search-ico" />
              <input
                id={id ? `${id}-search` : undefined}
                type="text"
                className="gf-picker-search"
                placeholder="Search fonts, scripts (Burmese, Arabic, CJK…)"
                value={query}
                autoFocus
                onChange={(e) => {
                  setQuery(e.target.value);
                  setVisibleLimit(48);
                }}
              />
              <span className="gf-picker-count mono">{totalVisibleMatches}</span>
            </div>

            {/* Script Filter Pills */}
            <div
              className="gf-script-strip"
              role="tablist"
              aria-label="Font script filters"
            >
              {FONT_SCRIPT_FILTERS.map((sf) => (
                <button
                  key={sf.id}
                  type="button"
                  role="tab"
                  data-script={sf.id}
                  aria-selected={scriptFilter === sf.id}
                  className={`gf-script-pill ${scriptFilter === sf.id ? 'active' : ''}`}
                  onClick={() => {
                    setScriptFilter(sf.id);
                    setVisibleLimit(48);
                  }}
                >
                  {sf.label}
                  {sf.id === 'my-fonts' && customFonts.length > 0 && (
                    <span className="gf-pill-badge">{customFonts.length}</span>
                  )}
                </button>
              ))}
            </div>

            {/* Category Filter Pills */}
            {showCategoryStrip && (
              <div className="gf-cat-strip" role="tablist" aria-label="Font categories">
                {CATEGORY_TABS.map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    role="tab"
                    aria-selected={category === t.id}
                    className={`gf-cat-pill ${category === t.id ? 'active' : ''}`}
                    onClick={() => {
                      setCategory(t.id);
                      setVisibleLimit(48);
                    }}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            )}

            <div className="gf-picker-list">
              {/* Active Brand Kit Fonts */}
              {!query.trim() &&
                scriptFilter === 'all' &&
                category === 'all' &&
                brandFontItems.length > 0 && (
                  <div className="gf-group">
                    <div className="gf-group-head">
                      <Sparkles size={10} /> Active Brand Kit
                    </div>
                    {brandFontItems.map(({ role, item }) => {
                      const selected = currentDisplayName === item.family;
                      return (
                        <button
                          key={`brand-${role}-${item.family}`}
                          type="button"
                          className={`gf-font-row ${selected ? 'selected' : ''}`}
                          onClick={() => handleSelectGoogleFont(item)}
                        >
                          <span
                            className="gf-font-name"
                            style={{ fontFamily: item.cssFamily }}
                          >
                            {item.family}
                          </span>
                          <span className="gf-font-meta">{role}</span>
                          {selected && <Check size={12} className="gf-check" />}
                        </button>
                      );
                    })}
                  </div>
                )}

              {/* Recent Fonts */}
              {recentItems.length > 0 &&
                scriptFilter === 'all' &&
                category === 'all' && (
                  <div className="gf-group">
                    <div className="gf-group-head">
                      <Clock size={10} /> Recent
                    </div>
                    {recentItems.map((item) => {
                      const selected = currentDisplayName === item.family;
                      return (
                        <button
                          key={`recent-${item.family}`}
                          type="button"
                          className={`gf-font-row ${selected ? 'selected' : ''}`}
                          onClick={() => {
                            void loadGoogleFontCoepSafe(item.family);
                            recordRecentFont(item.family);
                            setRecentNames(getRecentFonts());
                            onChange(item.cssFamily, item.family, {
                              rtl: item.rtl,
                            });
                            setOpen(false);
                          }}
                        >
                          <span
                            className="gf-font-name"
                            style={{ fontFamily: item.cssFamily }}
                          >
                            {item.family}
                          </span>
                          <span className="gf-font-meta">{item.meta}</span>
                          {selected && <Check size={12} className="gf-check" />}
                        </button>
                      );
                    })}
                  </div>
                )}

              {/* My Fonts (IndexedDB Custom Uploads) */}
              {showCustomGroup && (
                <div className="gf-group">
                  <div className="gf-group-head">
                    <Upload size={10} /> My Fonts ({filteredCustomFonts.length})
                  </div>
                  {filteredCustomFonts.length === 0 ? (
                    <div className="gf-empty">
                      {query.trim()
                        ? `No uploaded fonts match “${query}”.`
                        : 'No uploaded fonts yet. Click Upload Font below to import .ttf, .otf, or .woff2 files locally.'}
                    </div>
                  ) : (
                    filteredCustomFonts.map((rec) => {
                      const selected = currentDisplayName === rec.family;
                      return (
                        <div
                          key={rec.id}
                          className={`gf-font-row gf-font-row-custom ${selected ? 'selected' : ''}`}
                          role="button"
                          tabIndex={0}
                          onClick={() => handleSelectCustomFont(rec)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              handleSelectCustomFont(rec);
                            }
                          }}
                        >
                          <span
                            className="gf-font-name"
                            style={{ fontFamily: rec.cssFamily }}
                          >
                            {rec.family}
                          </span>
                          <span className="gf-font-meta">
                            {rec.format.toUpperCase()} · {formatBytesShort(rec.bytes)}
                          </span>
                          {selected && <Check size={12} className="gf-check" />}
                          <button
                            type="button"
                            className="gf-del-custom-btn"
                            title={`Delete ${rec.family}`}
                            aria-label={`Delete ${rec.family}`}
                            onClick={(e) => void handleDeleteCustomFont(e, rec)}
                          >
                            <Trash2 size={11} />
                          </button>
                        </div>
                      );
                    })
                  )}
                </div>
              )}

              {/* Multilingual Open-Source Font Pack (R2 Lazy-Loaded on Selection) */}
              {showMultilingualGroup && (
                <div className="gf-group">
                  <div className="gf-group-head">
                    <Globe size={10} />{' '}
                    {isMultilingualScript(scriptFilter)
                      ? `${SCRIPT_LABELS[scriptFilter]} Open-Source Fonts (${filteredMultilingual.length})`
                      : `Multilingual SIL OFL Pack (${filteredMultilingual.length})`}
                  </div>
                  {filteredMultilingual.length === 0 ? (
                    <div className="gf-empty">
                      No {isMultilingualScript(scriptFilter) ? SCRIPT_LABELS[scriptFilter] : 'multilingual'} fonts match “{query}”.
                    </div>
                  ) : (
                    (scriptFilter === 'all' && !query.trim()
                      ? filteredMultilingual.slice(0, 12)
                      : filteredMultilingual
                    ).map((entry) => {
                      const selected = currentDisplayName === entry.family;
                      return (
                        <button
                          key={`multi-${entry.id}`}
                          type="button"
                          className={`gf-font-row ${selected ? 'selected' : ''}`}
                          onClick={() => handleSelectMultilingualFont(entry)}
                          title={`${entry.family} · ${SCRIPT_LABELS[entry.script]} · ${entry.license}`}
                        >
                          <span className="gf-font-name-col">
                            <span
                              className="gf-font-name"
                              style={{ fontFamily: entry.cssFamily }}
                            >
                              {entry.family}
                            </span>
                            <span
                              className="gf-font-sample"
                              dir={entry.rtl ? 'rtl' : 'auto'}
                              style={{ fontFamily: entry.cssFamily }}
                            >
                              {entry.sample}
                            </span>
                          </span>
                          {entry.rtl && <span className="gf-rtl-badge">RTL</span>}
                          <span className="gf-font-meta">
                            {SCRIPT_LABELS[entry.script]}
                          </span>
                          {selected && <Check size={12} className="gf-check" />}
                        </button>
                      );
                    })
                  )}
                  {scriptFilter === 'all' &&
                    !query.trim() &&
                    filteredMultilingual.length > 12 && (
                      <div className="gf-script-hint">
                        Pick a script tab above to browse all {filteredMultilingual.length}{' '}
                        multilingual fonts.
                      </div>
                    )}
                </div>
              )}

              {/* Latin / Google Fonts Catalog */}
              {showGoogleCatalog && (
                <div className="gf-group">
                  <div className="gf-group-head">
                    {query.trim()
                      ? `Google Fonts Matches (${googleTotalMatches})`
                      : `Latin & Google Fonts (${TOTAL_GOOGLE_FONTS_COUNT.toLocaleString()})`}
                  </div>
                  {googleItems.length === 0 ? (
                    <div className="gf-empty">No Latin fonts match “{query}”.</div>
                  ) : (
                    googleItems.map((item) => {
                      const selected = currentDisplayName === item.family;
                      return (
                        <button
                          key={item.family}
                          type="button"
                          className={`gf-font-row ${selected ? 'selected' : ''}`}
                          onClick={() => handleSelectGoogleFont(item)}
                        >
                          <span
                            className="gf-font-name"
                            style={{ fontFamily: item.cssFamily }}
                          >
                            {item.family}
                          </span>
                          <span className="gf-font-meta">
                            {item.isSystem ? 'Local' : item.category}
                          </span>
                          {selected && <Check size={12} className="gf-check" />}
                        </button>
                      );
                    })
                  )}

                  {googleItems.length < googleTotalMatches && (
                    <button
                      type="button"
                      className="gf-load-more"
                      onClick={() => setVisibleLimit((n) => n + 60)}
                    >
                      Show more ({googleItems.length} of {googleTotalMatches})
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Footer: Upload Font (.ttf/.otf/.woff2) backed by IndexedDB */}
            <div className="gf-upload-bar">
              <input
                ref={uploadInputRef}
                type="file"
                accept=".ttf,.otf,.woff2,font/ttf,font/otf,font/woff2"
                multiple
                style={{ display: 'none' }}
                onChange={(e) => void handleUploadFiles(e.target.files)}
              />
              <button
                type="button"
                className="gf-upload-btn"
                disabled={uploadBusy}
                onClick={() => uploadInputRef.current?.click()}
              >
                <Upload size={12} />
                <span>
                  {uploadBusy ? 'Importing font…' : 'Upload Font (.ttf/.otf/.woff2)'}
                </span>
              </button>
              {uploadStatus && <div className="gf-upload-status">{uploadStatus}</div>}
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <div ref={anchorRef} className={`gf-picker-anchor ${compact ? 'compact' : ''}`}>
      <button
        id={id}
        type="button"
        className={`gf-picker-trigger ${open ? 'open' : ''}`}
        aria-label={ariaLabel}
        aria-expanded={open}
        onClick={() => {
          if (!open) {
            computePopoverPos();
            setUploadStatus(null);
          }
          setOpen((v) => !v);
          setRecentNames(getRecentFonts());
        }}
        title={`Font: ${currentDisplayName} (Multilingual SIL OFL + Google Fonts)`}
      >
        <Type size={compact ? 11 : 12} className="gf-picker-icon" />
        <span className="gf-picker-label" style={{ fontFamily: value }}>
          {currentDisplayName}
        </span>
        <ChevronDown size={11} className="gf-picker-caret" />
      </button>
      {popoverNode}
    </div>
  );
}
