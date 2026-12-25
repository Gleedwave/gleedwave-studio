import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Check, ChevronDown, Clock, Search, Sparkles, Type } from 'lucide-react';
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

interface FontPickerProps {
  id?: string;
  value: string;
  onChange: (cssFontFamily: string, displayName: string) => void;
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
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<GoogleFontCategory | 'all'>('all');
  const [visibleLimit, setVisibleLimit] = useState(48);
  const [recentNames, setRecentNames] = useState<string[]>(() => getRecentFonts());
  const [popoverStyle, setPopoverStyle] = useState<{
    top: number;
    left: number;
    isDark: boolean;
  }>({ top: 0, left: 0, isDark: false });

  const currentDisplayName = extractFontDisplayName(value);

  // Ensure currently selected font is loaded on mount/change
  useEffect(() => {
    if (value) void loadGoogleFontCoepSafe(value);
  }, [value]);

  const computePopoverPos = useCallback(() => {
    const el = anchorRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const popW = 288;
    const popH = 380;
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
      Boolean(el.closest('.cut-dark, .photo-ws.dark'));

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

  const { items, totalMatches } = useMemo(
    () => searchGoogleFonts({ query, category, limit: visibleLimit }),
    [query, category, visibleLimit],
  );

  // Lazily load first ~14 visible fonts when picker opens or search changes (COEP-safe CORS)
  useEffect(() => {
    if (!open) return;
    const previewBatch = items.slice(0, 14);
    for (const item of previewBatch) {
      if (!item.isSystem) {
        void loadGoogleFontCoepSafe(item.family);
      }
    }
  }, [open, items]);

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
    return recentNames
      .map((name) => lookupGoogleFont(name))
      .filter((x): x is GoogleFontItem => x !== null)
      .slice(0, 6);
  }, [recentNames, query]);

  const handleSelectFont = (item: GoogleFontItem) => {
    void loadGoogleFontCoepSafe(item.family);
    recordRecentFont(item.family);
    setRecentNames(getRecentFonts());
    onChange(item.cssFamily, item.family);
    setOpen(false);
  };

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
            aria-label="Google Fonts Catalog"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="gf-picker-search-wrap">
              <Search size={13} className="gf-search-ico" />
              <input
                id={id ? `${id}-search` : undefined}
                type="text"
                className="gf-picker-search"
                placeholder={`Search ${TOTAL_GOOGLE_FONTS_COUNT.toLocaleString()} Google Fonts…`}
                value={query}
                autoFocus
                onChange={(e) => {
                  setQuery(e.target.value);
                  setVisibleLimit(48);
                }}
              />
              <span className="gf-picker-count mono">{totalMatches}</span>
            </div>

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

            <div className="gf-picker-list">
              {/* Active Brand Kit Fonts */}
              {!query.trim() && category === 'all' && brandFontItems.length > 0 && (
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
                        onMouseEnter={() => void loadGoogleFontCoepSafe(item.family)}
                        onClick={() => handleSelectFont(item)}
                      >
                        <span className="gf-font-name" style={{ fontFamily: item.cssFamily }}>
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
              {recentItems.length > 0 && category === 'all' && (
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
                        onMouseEnter={() => void loadGoogleFontCoepSafe(item.family)}
                        onClick={() => handleSelectFont(item)}
                      >
                        <span className="gf-font-name" style={{ fontFamily: item.cssFamily }}>
                          {item.family}
                        </span>
                        <span className="gf-font-meta">{item.category}</span>
                        {selected && <Check size={12} className="gf-check" />}
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Catalog Results */}
              <div className="gf-group">
                <div className="gf-group-head">
                  {query.trim()
                    ? `Matches (${totalMatches})`
                    : `Google Fonts Catalog (${TOTAL_GOOGLE_FONTS_COUNT.toLocaleString()})`}
                </div>
                {items.length === 0 ? (
                  <div className="gf-empty">No fonts match “{query}”.</div>
                ) : (
                  items.map((item) => {
                    const selected = currentDisplayName === item.family;
                    return (
                      <button
                        key={item.family}
                        type="button"
                        className={`gf-font-row ${selected ? 'selected' : ''}`}
                        onMouseEnter={() => void loadGoogleFontCoepSafe(item.family)}
                        onClick={() => handleSelectFont(item)}
                      >
                        <span className="gf-font-name" style={{ fontFamily: item.cssFamily }}>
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

                {items.length < totalMatches && (
                  <button
                    type="button"
                    className="gf-load-more"
                    onClick={() => setVisibleLimit((n) => n + 60)}
                  >
                    Show more ({items.length} of {totalMatches})
                  </button>
                )}
              </div>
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
          if (!open) computePopoverPos();
          setOpen((v) => !v);
          setRecentNames(getRecentFonts());
        }}
        title={`Font: ${currentDisplayName} (${TOTAL_GOOGLE_FONTS_COUNT.toLocaleString()} Google Fonts)`}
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
