import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronDown, Loader2, Search, Type, X } from 'lucide-react';
import {
  GOOGLE_FONT_CATEGORIES,
  ensureFontLoaded,
  extractPrimaryFontFamily,
  fetchFontsIndex,
  getCachedFontsIndex,
  type CuratedFontEntry,
  type GoogleFontCategory,
} from '../utils/fontLibrary';

interface GoogleFontPickerProps {
  id?: string;
  value: string;
  weight?: number;
  onChange: (cssStack: string, entry: CuratedFontEntry) => void;
  ariaLabel?: string;
  variant?: 'toolbar' | 'field';
  placeholder?: string;
}

const PAGE_STEP = 40;

/**
 * Searchable, category-filterable, paginated Google Fonts picker (1,961+ fonts).
 * - Renders only a compact slice (40 rows + infinite scroll) so the dropdown never freezes.
 * - Loads font binaries strictly on demand when selected (or optionally on hover preview).
 * - 100% COEP-safe via `ensureFontLoaded`.
 */
export function GoogleFontPicker({
  id,
  value,
  weight = 400,
  onChange,
  ariaLabel = 'Select font family',
  variant = 'field',
  placeholder = 'Search 1,900+ Google Fonts…',
}: GoogleFontPickerProps) {
  const [open, setOpen] = useState(false);
  const [fonts, setFonts] = useState<CuratedFontEntry[]>(() => getCachedFontsIndex());
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [loadingFontId, setLoadingFontId] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'all' | GoogleFontCategory>('all');
  const [visibleCount, setVisibleCount] = useState(PAGE_STEP);

  const rootRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const listRef = useRef<HTMLDivElement | null>(null);

  const currentFamily = useMemo(
    () => extractPrimaryFontFamily(value) || 'Inter',
    [value],
  );

  // Lazy-fetch full catalog manifest only when the user opens the picker
  useEffect(() => {
    if (!open) return;
    let active = true;
    if (fonts.length < 100) {
      queueMicrotask(() => {
        if (active) setLoadingCatalog(true);
      });
      void fetchFontsIndex().then((list) => {
        if (!active) return;
        setFonts(list);
        setLoadingCatalog(false);
      });
    }
    const timer = window.setTimeout(() => {
      inputRef.current?.focus();
    }, 20);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [open, fonts.length]);

  // Close on outside click or Escape
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('pointerdown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return fonts.filter((f) => {
      if (category !== 'all' && f.category !== category) return false;
      if (!q) return true;
      return (
        f.family.toLowerCase().includes(q) ||
        f.category.toLowerCase().includes(q)
      );
    });
  }, [fonts, query, category]);

  const visibleFonts = useMemo(
    () => filtered.slice(0, visibleCount),
    [filtered, visibleCount],
  );

  const handleSelect = async (entry: CuratedFontEntry) => {
    setLoadingFontId(entry.id);
    onChange(entry.cssStack, entry);
    setOpen(false);
    try {
      await ensureFontLoaded(entry.family, weight);
    } finally {
      setLoadingFontId(null);
    }
  };

  const handleScroll = () => {
    const el = listRef.current;
    if (!el) return;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 80) {
      setVisibleCount((prev) =>
        prev < filtered.length ? Math.min(filtered.length, prev + PAGE_STEP) : prev,
      );
    }
  };

  return (
    <div
      ref={rootRef}
      className={`gfp-root ${variant === 'toolbar' ? 'gfp-toolbar' : 'gfp-field'} ${open ? 'open' : ''}`}
    >
      <button
        id={id}
        type="button"
        className="gfp-trigger"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          setOpen((v) => !v);
          setVisibleCount(PAGE_STEP);
        }}
        title={`Font: ${currentFamily}`}
      >
        <Type size={13} className="gfp-trigger-ico" />
        <span className="gfp-trigger-label" style={{ fontFamily: value || undefined }}>
          {currentFamily}
        </span>
        {loadingFontId ? (
          <Loader2 size={12} className="spin gfp-trigger-caret" />
        ) : (
          <ChevronDown size={12} className="gfp-trigger-caret" />
        )}
      </button>

      {open && (
        <div className="gfp-popover" role="dialog" aria-label="Google Fonts Picker">
          <div className="gfp-search-row">
            <Search size={13} className="gfp-search-ico" />
            <input
              ref={inputRef}
              id={id ? `${id}-search` : undefined}
              type="text"
              className="gfp-search-input"
              placeholder={placeholder}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setVisibleCount(PAGE_STEP);
              }}
            />
            {query && (
              <button
                type="button"
                className="gfp-clear-btn"
                onClick={() => {
                  setQuery('');
                  setVisibleCount(PAGE_STEP);
                  inputRef.current?.focus();
                }}
                aria-label="Clear font search"
              >
                <X size={12} />
              </button>
            )}
          </div>

          <div className="gfp-cat-row" role="tablist" aria-label="Font categories">
            {GOOGLE_FONT_CATEGORIES.map((cat) => (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={category === cat.id}
                className={`gfp-cat-pill ${category === cat.id ? 'active' : ''}`}
                onClick={() => {
                  setCategory(cat.id);
                  setVisibleCount(PAGE_STEP);
                }}
              >
                {cat.label}
              </button>
            ))}
          </div>

          <div className="gfp-meta-bar">
            <span>
              {loadingCatalog
                ? 'Loading Google Fonts catalog…'
                : `${filtered.length.toLocaleString()} open-source fonts`}
            </span>
            <span className="gfp-coep-tag">On-demand · COEP-safe</span>
          </div>

          <div
            ref={listRef}
            className="gfp-list"
            role="listbox"
            aria-label="Matching Google Fonts"
            onScroll={handleScroll}
          >
            {visibleFonts.length === 0 ? (
              <div className="gfp-empty">No fonts match “{query}”.</div>
            ) : (
              <>
                {visibleFonts.map((entry) => {
                  const isSelected =
                    entry.family.toLowerCase() === currentFamily.toLowerCase();
                  return (
                    <button
                      key={entry.id}
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      className={`gfp-option ${isSelected ? 'selected' : ''}`}
                      onClick={() => void handleSelect(entry)}
                    >
                      <span className="gfp-option-main">
                        <span
                          className="gfp-option-name"
                          style={{
                            fontFamily: entry.bundled || isSelected ? entry.cssStack : undefined,
                          }}
                        >
                          {entry.family}
                        </span>
                        <span className="gfp-option-meta">
                          {entry.category} · {entry.weights.length}w
                          {entry.bundled ? ' · Offline' : ''}
                        </span>
                      </span>
                      {isSelected && <Check size={13} className="gfp-option-check" />}
                    </button>
                  );
                })}
                {visibleFonts.length < filtered.length && (
                  <button
                    type="button"
                    className="gfp-load-more"
                    onClick={() =>
                      setVisibleCount((prev) =>
                        Math.min(filtered.length, prev + PAGE_STEP),
                      )
                    }
                  >
                    Show more ({filtered.length - visibleFonts.length} remaining)
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
