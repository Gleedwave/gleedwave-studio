import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDownToLine,
  ArrowDown,
  ArrowUp,
  ArrowUpToLine,
  Copy,
  Trash2,
  Group,
  Ungroup,
  ChevronDown,
  Search,
  Check,
  X,
  Clock,
  Loader2,
} from 'lucide-react';
import {
  BACKGROUND_SWATCHES,
  STROKE_SWATCHES,
  type BoardFillStyle,
  type BoardRoundness,
  type BoardStrokeStyle,
  type BoardStyleState,
  type BoardToolId,
} from './boardTypes';
import {
  BOARD_QUICK_FONT_PILLS,
  WEDDING_CALLIGRAPHY_FONTS,
  getBoardFontPreviewStack,
  loadBoardGoogleFont,
  registerBoardGoogleFont,
  resolveBoardFontFamilyName,
} from './boardFonts';
import {
  fetchFontsIndex,
  getCachedFontsIndex,
  type CuratedFontEntry,
  type GoogleFontCategory,
} from '../utils/fontLibrary';
import { getRecentFonts } from '../lib/googleFonts';

interface BoardPropertiesPanelProps {
  visible: boolean;
  activeTool: BoardToolId;
  selectedCount: number;
  hasSelectedText: boolean;
  canGroup: boolean;
  canUngroup: boolean;
  styleState: BoardStyleState;
  onUpdateStyle: (patch: Partial<BoardStyleState>) => void;
  onLayerOrder: (action: 'sendToBack' | 'sendBackward' | 'bringForward' | 'bringToFront') => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onGroup: () => void;
  onUngroup: () => void;
}

type FontFilterCategory = 'all' | 'wedding' | GoogleFontCategory;

const FONT_FILTER_TABS: { id: FontFilterCategory; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'wedding', label: 'Calligraphy / Wedding' },
  { id: 'handwriting', label: 'Handwriting' },
  { id: 'serif', label: 'Serif' },
  { id: 'sans-serif', label: 'Sans-Serif' },
  { id: 'display', label: 'Display' },
  { id: 'monospace', label: 'Mono' },
];

const FONT_PAGE_SIZE = 48;

const FONT_SIZES = [
  { value: 16, label: 'S' },
  { value: 20, label: 'M' },
  { value: 28, label: 'L' },
  { value: 36, label: 'XL' },
];

export function BoardPropertiesPanel({
  visible,
  activeTool,
  selectedCount,
  hasSelectedText,
  canGroup,
  canUngroup,
  styleState,
  onUpdateStyle,
  onLayerOrder,
  onDuplicate,
  onDelete,
  onGroup,
  onUngroup,
}: BoardPropertiesPanelProps) {
  const [fontDropdownOpen, setFontDropdownOpen] = useState(false);
  const [fontCatalog, setFontCatalog] = useState<CuratedFontEntry[]>(() =>
    getCachedFontsIndex(),
  );
  const [fontCatalogLoading, setFontCatalogLoading] = useState(false);
  const [fontSearch, setFontSearch] = useState('');
  const [fontFilter, setFontFilter] = useState<FontFilterCategory>('all');
  const [fontVisibleCount, setFontVisibleCount] = useState(FONT_PAGE_SIZE);
  const [loadingFontFamily, setLoadingFontFamily] = useState<string | null>(null);
  const [recentFonts, setRecentFonts] = useState<string[]>(() => getRecentFonts());
  const fontPickerRef = useRef<HTMLDivElement | null>(null);
  const fontSearchInputRef = useRef<HTMLInputElement | null>(null);

  const activeFontName =
    styleState.fontFamilyName || resolveBoardFontFamilyName(styleState.fontFamily);

  useEffect(() => {
    if (!fontDropdownOpen) return;
    let active = true;
    setRecentFonts(getRecentFonts());
    if (fontCatalog.length < 100) {
      setFontCatalogLoading(true);
      void fetchFontsIndex().then((list) => {
        if (!active) return;
        setFontCatalog(list);
        setFontCatalogLoading(false);
      });
    }
    const t = window.setTimeout(() => fontSearchInputRef.current?.focus(), 20);
    return () => {
      active = false;
      window.clearTimeout(t);
    };
  }, [fontDropdownOpen, fontCatalog.length]);

  useEffect(() => {
    if (!fontDropdownOpen) return;
    const onOutside = (e: PointerEvent) => {
      if (fontPickerRef.current && !fontPickerRef.current.contains(e.target as Node)) {
        setFontDropdownOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setFontDropdownOpen(false);
    };
    window.addEventListener('pointerdown', onOutside);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onOutside);
      window.removeEventListener('keydown', onKey);
    };
  }, [fontDropdownOpen]);

  const filteredFonts = useMemo(() => {
    const q = fontSearch.trim().toLowerCase();
    return fontCatalog.filter((entry) => {
      if (fontFilter === 'wedding') {
        const lower = entry.family.toLowerCase();
        if (
          !WEDDING_CALLIGRAPHY_FONTS.has(lower) &&
          !(entry.category === 'handwriting' && /script|brush|vibes|cursive|callig/i.test(entry.family))
        ) {
          return false;
        }
      } else if (fontFilter !== 'all' && entry.category !== fontFilter) {
        return false;
      }
      if (!q) return true;
      return (
        entry.family.toLowerCase().includes(q) ||
        entry.category.toLowerCase().includes(q)
      );
    });
  }, [fontCatalog, fontFilter, fontSearch]);

  const visibleFonts = useMemo(
    () => filteredFonts.slice(0, fontVisibleCount),
    [filteredFonts, fontVisibleCount],
  );

  const applyGoogleFontFamily = async (family: string) => {
    const fontFamilyId = registerBoardGoogleFont(family);
    onUpdateStyle({ fontFamily: fontFamilyId, fontFamilyName: family });
    setLoadingFontFamily(family);
    try {
      await loadBoardGoogleFont(family);
      // Re-apply after font face finishes loading so Excalidraw re-renders text metrics immediately
      onUpdateStyle({ fontFamily: fontFamilyId, fontFamilyName: family });
      setRecentFonts(getRecentFonts());
    } finally {
      setLoadingFontFamily((cur) => (cur === family ? null : cur));
    }
  };

  if (!visible) return null;

  const showFill =
    activeTool === 'rectangle' ||
    activeTool === 'diamond' ||
    activeTool === 'ellipse' ||
    selectedCount > 0;

  const showEdges =
    activeTool === 'rectangle' ||
    activeTool === 'diamond' ||
    activeTool === 'arrow' ||
    activeTool === 'line' ||
    selectedCount > 0;

  const showTextControls = activeTool === 'text' || hasSelectedText;

  const normalizeHex = (color: string, fallback: string) =>
    /^#[0-9a-f]{6}$/i.test(color) ? color : fallback;

  return (
    <aside
      id="board-properties-panel"
      className="ex-props-card"
      aria-label="Element properties"
      onPointerDown={(e) => e.stopPropagation()}
    >
      {/* Stroke Color */}
      <div className="ex-prop-section">
        <div className="ex-prop-label">Stroke</div>
        <div className="ex-swatch-row">
          {STROKE_SWATCHES.map((hex) => (
            <button
              key={hex}
              type="button"
              className={`ex-swatch ${
                styleState.strokeColor.toLowerCase() === hex.toLowerCase() ? 'active' : ''
              }`}
              style={{ backgroundColor: hex }}
              onClick={() => onUpdateStyle({ strokeColor: hex })}
              title={`Stroke ${hex}`}
              aria-label={`Stroke color ${hex}`}
            />
          ))}
          <div className="ex-swatch-divider" />
          <label className="ex-color-picker-btn" title="Custom stroke hex color">
            <span
              className="ex-color-picker-preview"
              style={{ backgroundColor: normalizeHex(styleState.strokeColor, '#1e1e1e') }}
            />
            <input
              id="board-prop-stroke-hex"
              type="color"
              value={normalizeHex(styleState.strokeColor, '#1e1e1e')}
              onChange={(e) => onUpdateStyle({ strokeColor: e.target.value })}
              aria-label="Custom stroke color"
            />
          </label>
        </div>
      </div>

      {/* Background Fill */}
      {showFill && (
        <div className="ex-prop-section">
          <div className="ex-prop-label">Background</div>
          <div className="ex-swatch-row">
            {BACKGROUND_SWATCHES.map((hex) => {
              const isTransparent = hex === 'transparent';
              const isSelected =
                styleState.backgroundColor.toLowerCase() === hex.toLowerCase();
              return (
                <button
                  key={hex}
                  type="button"
                  className={`ex-swatch ${isTransparent ? 'transparent' : ''} ${
                    isSelected ? 'active' : ''
                  }`}
                  style={isTransparent ? undefined : { backgroundColor: hex }}
                  onClick={() => onUpdateStyle({ backgroundColor: hex })}
                  title={isTransparent ? 'Transparent fill' : `Background ${hex}`}
                  aria-label={isTransparent ? 'Transparent background' : `Background color ${hex}`}
                />
              );
            })}
            <div className="ex-swatch-divider" />
            <label className="ex-color-picker-btn" title="Custom background hex color">
              <span
                className={`ex-color-picker-preview ${
                  styleState.backgroundColor === 'transparent' ? 'transparent' : ''
                }`}
                style={
                  styleState.backgroundColor === 'transparent'
                    ? undefined
                    : { backgroundColor: normalizeHex(styleState.backgroundColor, '#a5d8ff') }
                }
              />
              <input
                id="board-prop-bg-hex"
                type="color"
                value={normalizeHex(styleState.backgroundColor, '#a5d8ff')}
                onChange={(e) => onUpdateStyle({ backgroundColor: e.target.value })}
                aria-label="Custom background color"
              />
            </label>
          </div>
        </div>
      )}

      {/* Fill Style */}
      {showFill && (
        <div className="ex-prop-section">
          <div className="ex-prop-label">Fill</div>
          <div className="ex-toggle-row">
            {(
              [
                ['hachure', 'Hachure'],
                ['cross-hatch', 'Cross-hatch'],
                ['solid', 'Solid'],
              ] as [BoardFillStyle, string][]
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                className={`ex-opt-btn ${styleState.fillStyle === val ? 'active' : ''}`}
                onClick={() => onUpdateStyle({ fillStyle: val })}
                title={label}
                aria-label={`Fill style: ${label}`}
                aria-pressed={styleState.fillStyle === val}
              >
                {val === 'hachure' && (
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                    <rect x="2" y="2" width="12" height="12" rx="2" stroke="currentColor" strokeWidth="1.4" />
                    <path d="M4 11L11 4M7 12L12 7M4 7L7 4" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
                  </svg>
                )}
                {val === 'cross-hatch' && (
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                    <rect x="2" y="2" width="12" height="12" rx="2" stroke="currentColor" strokeWidth="1.4" />
                    <path d="M4 11L11 4M5 4L12 11M4 7L9 12" stroke="currentColor" strokeWidth="1.15" strokeLinecap="round" />
                  </svg>
                )}
                {val === 'solid' && (
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                    <rect x="2" y="2" width="12" height="12" rx="2" fill="currentColor" />
                  </svg>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Stroke Width */}
      <div className="ex-prop-section">
        <div className="ex-prop-label">Stroke width</div>
        <div className="ex-toggle-row">
          {(
            [
              [1, 'Thin', 1.5],
              [2, 'Bold', 2.8],
              [4, 'Extra bold', 4.5],
            ] as const
          ).map(([val, label, h]) => (
            <button
              key={val}
              type="button"
              className={`ex-opt-btn ${styleState.strokeWidth === val ? 'active' : ''}`}
              onClick={() => onUpdateStyle({ strokeWidth: val })}
              title={label}
              aria-label={`Stroke width: ${label}`}
              aria-pressed={styleState.strokeWidth === val}
            >
              <span
                className="ex-stroke-bar"
                style={{ height: `${h}px` }}
              />
            </button>
          ))}
        </div>
      </div>

      {/* Stroke Style */}
      <div className="ex-prop-section">
        <div className="ex-prop-label">Stroke style</div>
        <div className="ex-toggle-row">
          {(
            [
              ['solid', 'Solid'],
              ['dashed', 'Dashed'],
              ['dotted', 'Dotted'],
            ] as [BoardStrokeStyle, string][]
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              className={`ex-opt-btn ${styleState.strokeStyle === val ? 'active' : ''}`}
              onClick={() => onUpdateStyle({ strokeStyle: val })}
              title={label}
              aria-label={`Stroke style: ${label}`}
              aria-pressed={styleState.strokeStyle === val}
            >
              {val === 'solid' && (
                <svg width="18" height="10" viewBox="0 0 18 10">
                  <line x1="1" y1="5" x2="17" y2="5" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
                </svg>
              )}
              {val === 'dashed' && (
                <svg width="18" height="10" viewBox="0 0 18 10">
                  <line x1="1" y1="5" x2="17" y2="5" stroke="currentColor" strokeWidth="2" strokeDasharray="4 3" strokeLinecap="round" />
                </svg>
              )}
              {val === 'dotted' && (
                <svg width="18" height="10" viewBox="0 0 18 10">
                  <line x1="2" y1="5" x2="16" y2="5" stroke="currentColor" strokeWidth="2.2" strokeDasharray="1 3.5" strokeLinecap="round" />
                </svg>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Sloppiness / Roughness */}
      <div className="ex-prop-section">
        <div className="ex-prop-label">Sloppiness</div>
        <div className="ex-toggle-row">
          {(
            [
              [0, 'Architect'],
              [1, 'Artist'],
              [2, 'Cartoonist'],
            ] as const
          ).map(([val, label]) => (
            <button
              key={val}
              type="button"
              className={`ex-opt-btn ${styleState.roughness === val ? 'active' : ''}`}
              onClick={() => onUpdateStyle({ roughness: val })}
              title={label}
              aria-label={`Sloppiness: ${label}`}
              aria-pressed={styleState.roughness === val}
            >
              {val === 0 && (
                <svg width="18" height="12" viewBox="0 0 18 12" fill="none">
                  <path d="M1 6H17" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                </svg>
              )}
              {val === 1 && (
                <svg width="18" height="12" viewBox="0 0 18 12" fill="none">
                  <path d="M1 7C4 4.5 7 8 10 5.5C13 3.5 15 6.5 17 5.5" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
              )}
              {val === 2 && (
                <svg width="18" height="12" viewBox="0 0 18 12" fill="none">
                  <path d="M1 8C3.5 2.5 6 10 9 4.5C12 1.5 14.5 10 17 4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
                </svg>
              )}
            </button>
          ))}
        </div>
      </div>

      {/* Edges */}
      {showEdges && (
        <div className="ex-prop-section">
          <div className="ex-prop-label">Edges</div>
          <div className="ex-toggle-row">
            {(
              [
                ['sharp', 'Sharp'],
                ['round', 'Rounded'],
              ] as [BoardRoundness, string][]
            ).map(([val, label]) => (
              <button
                key={val}
                type="button"
                className={`ex-opt-btn ${styleState.roundness === val ? 'active' : ''}`}
                onClick={() => onUpdateStyle({ roundness: val })}
                title={label}
                aria-label={`Edges: ${label}`}
                aria-pressed={styleState.roundness === val}
              >
                {val === 'sharp' ? (
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                    <path d="M3 13V4H13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="square" />
                  </svg>
                ) : (
                  <svg width="16" height="16" viewBox="0 0 16 16" fill="none">
                    <path d="M3 13V7.5C3 5.01 5.01 3 7.5 3H13" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
                  </svg>
                )}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Typography (Text tool or text selected) */}
      {showTextControls && (
        <>
          <div className="ex-prop-section" ref={fontPickerRef}>
            <div className="ex-prop-label">Font family</div>
            {/* Quick 1-click style pills: Hand, Sans, Serif, Script, Mono */}
            <div className="ex-font-quick-pills" role="group" aria-label="Quick font styles">
              {BOARD_QUICK_FONT_PILLS.map((pill) => {
                const isActive =
                  activeFontName.toLowerCase() === pill.family.toLowerCase() ||
                  (pill.builtinId !== undefined && styleState.fontFamily === pill.builtinId);
                return (
                  <button
                    key={pill.id}
                    id={`board-font-pill-${pill.id}`}
                    type="button"
                    className={`ex-opt-btn text-opt ex-font-pill-btn ${isActive ? 'active' : ''}`}
                    onClick={() => void applyGoogleFontFamily(pill.family)}
                    title={pill.title}
                    aria-pressed={isActive}
                  >
                    {pill.label}
                  </button>
                );
              })}
            </div>

            {/* Searchable Google Fonts Dropdown Trigger */}
            <div className="ex-font-dropdown-anchor">
              <button
                id="board-font-picker-trigger"
                type="button"
                className={`ex-font-dropdown-trigger ${fontDropdownOpen ? 'open' : ''}`}
                aria-haspopup="listbox"
                aria-expanded={fontDropdownOpen}
                aria-label="Choose Google Font"
                onClick={() => {
                  setFontDropdownOpen((v) => !v);
                  setFontVisibleCount(FONT_PAGE_SIZE);
                }}
              >
                <span
                  className="ex-font-trigger-name"
                  style={{ fontFamily: getBoardFontPreviewStack(activeFontName) }}
                >
                  {activeFontName}
                </span>
                {loadingFontFamily ? (
                  <Loader2 size={12} className="ex-spin" />
                ) : (
                  <ChevronDown size={13} />
                )}
              </button>

              {fontDropdownOpen && (
                <div
                  id="board-font-picker-popover"
                  className="ex-font-popover"
                  role="dialog"
                  aria-label="Google Fonts Picker"
                >
                  <div className="ex-font-search-row">
                    <Search size={13} className="ex-font-search-ico" aria-hidden="true" />
                    <input
                      ref={fontSearchInputRef}
                      id="board-font-picker-search"
                      type="text"
                      className="ex-font-search-input"
                      value={fontSearch}
                      onChange={(e) => {
                        setFontSearch(e.target.value);
                        setFontVisibleCount(FONT_PAGE_SIZE);
                      }}
                      placeholder="Search 1,900+ Google Fonts…"
                      aria-label="Search Google Fonts"
                    />
                    {fontSearch && (
                      <button
                        type="button"
                        className="ex-font-search-clear"
                        onClick={() => {
                          setFontSearch('');
                          setFontVisibleCount(FONT_PAGE_SIZE);
                          fontSearchInputRef.current?.focus();
                        }}
                        aria-label="Clear font search"
                      >
                        <X size={12} />
                      </button>
                    )}
                  </div>

                  {/* Category filter pills */}
                  <div
                    className="ex-font-cat-row"
                    role="tablist"
                    aria-label="Font categories"
                  >
                    {FONT_FILTER_TABS.map((tab) => (
                      <button
                        key={tab.id}
                        id={`board-font-cat-${tab.id}`}
                        type="button"
                        role="tab"
                        aria-selected={fontFilter === tab.id}
                        className={`ex-font-cat-pill ${fontFilter === tab.id ? 'active' : ''}`}
                        onClick={() => {
                          setFontFilter(tab.id);
                          setFontVisibleCount(FONT_PAGE_SIZE);
                        }}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>

                  {/* Recent fonts strip */}
                  {!fontSearch.trim() && fontFilter === 'all' && recentFonts.length > 0 && (
                    <div className="ex-font-recent-section">
                      <div className="ex-font-recent-head">
                        <Clock size={11} />
                        <span>Recent</span>
                      </div>
                      <div className="ex-font-recent-chips">
                        {recentFonts.slice(0, 6).map((fam) => (
                          <button
                            key={fam}
                            type="button"
                            className={`ex-font-recent-chip ${
                              activeFontName.toLowerCase() === fam.toLowerCase() ? 'active' : ''
                            }`}
                            style={{ fontFamily: getBoardFontPreviewStack(fam) }}
                            onClick={() => {
                              void applyGoogleFontFamily(fam);
                              setFontDropdownOpen(false);
                            }}
                          >
                            {fam}
                          </button>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="ex-font-meta-bar">
                    <span>
                      {fontCatalogLoading
                        ? 'Loading fonts…'
                        : `${filteredFonts.length.toLocaleString()} Google Fonts`}
                    </span>
                  </div>

                  <div
                    className="ex-font-list"
                    role="listbox"
                    aria-label="Google Fonts list"
                    onScroll={(e) => {
                      const el = e.currentTarget;
                      if (el.scrollTop + el.clientHeight >= el.scrollHeight - 60) {
                        setFontVisibleCount((prev) =>
                          prev < filteredFonts.length
                            ? Math.min(filteredFonts.length, prev + FONT_PAGE_SIZE)
                            : prev,
                        );
                      }
                    }}
                  >
                    {visibleFonts.length === 0 ? (
                      <div className="ex-font-empty">No fonts match &ldquo;{fontSearch}&rdquo;.</div>
                    ) : (
                      visibleFonts.map((entry) => {
                        const isSelected =
                          entry.family.toLowerCase() === activeFontName.toLowerCase();
                        return (
                          <button
                            key={entry.id}
                            type="button"
                            role="option"
                            aria-selected={isSelected}
                            data-font-family={entry.family}
                            className={`ex-font-option ${isSelected ? 'selected' : ''}`}
                            onClick={() => {
                              void applyGoogleFontFamily(entry.family);
                              setFontDropdownOpen(false);
                            }}
                          >
                            <span
                              className="ex-font-option-name"
                              style={{
                                fontFamily: getBoardFontPreviewStack(
                                  entry.family,
                                  entry.category,
                                ),
                              }}
                            >
                              {entry.family}
                            </span>
                            <span className="ex-font-option-cat">
                              {entry.category}
                              {isSelected && <Check size={12} />}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                </div>
              )}
            </div>
          </div>

          <div className="ex-prop-section">
            <div className="ex-prop-label">Font size</div>
            <div className="ex-toggle-row">
              {FONT_SIZES.map((s) => (
                <button
                  key={s.value}
                  type="button"
                  className={`ex-opt-btn text-opt ${
                    Math.abs(styleState.fontSize - s.value) <= 2 ? 'active' : ''
                  }`}
                  onClick={() => onUpdateStyle({ fontSize: s.value })}
                  title={`Font size ${s.label} (${s.value}px)`}
                  aria-pressed={Math.abs(styleState.fontSize - s.value) <= 2}
                >
                  {s.label}
                </button>
              ))}
            </div>
          </div>
        </>
      )}

      {/* Opacity */}
      <div className="ex-prop-section">
        <div className="ex-prop-label-row">
          <span className="ex-prop-label">Opacity</span>
          <span className="ex-prop-value">{styleState.opacity}%</span>
        </div>
        <input
          id="board-prop-opacity"
          type="range"
          min={0}
          max={100}
          step={5}
          value={styleState.opacity}
          onChange={(e) => onUpdateStyle({ opacity: Number(e.target.value) })}
          className="ex-opacity-slider"
          aria-label="Opacity"
        />
      </div>

      {/* Layers & Actions (only when elements are selected) */}
      {selectedCount > 0 && (
        <>
          <div className="ex-prop-section">
            <div className="ex-prop-label">Layers</div>
            <div className="ex-toggle-row four-col">
              <button
                type="button"
                className="ex-opt-btn"
                onClick={() => onLayerOrder('sendToBack')}
                title="Send to back (Ctrl+Shift+[)"
                aria-label="Send to back"
              >
                <ArrowDownToLine size={14} />
              </button>
              <button
                type="button"
                className="ex-opt-btn"
                onClick={() => onLayerOrder('sendBackward')}
                title="Send backward (Ctrl+[)"
                aria-label="Send backward"
              >
                <ArrowDown size={14} />
              </button>
              <button
                type="button"
                className="ex-opt-btn"
                onClick={() => onLayerOrder('bringForward')}
                title="Bring forward (Ctrl+])"
                aria-label="Bring forward"
              >
                <ArrowUp size={14} />
              </button>
              <button
                type="button"
                className="ex-opt-btn"
                onClick={() => onLayerOrder('bringToFront')}
                title="Bring to front (Ctrl+Shift+])"
                aria-label="Bring to front"
              >
                <ArrowUpToLine size={14} />
              </button>
            </div>
          </div>

          <div className="ex-prop-section">
            <div className="ex-prop-label">Actions</div>
            <div className="ex-toggle-row four-col">
              <button
                id="board-prop-duplicate-btn"
                type="button"
                className="ex-opt-btn"
                onClick={onDuplicate}
                title="Duplicate (Ctrl+D)"
                aria-label="Duplicate selection"
              >
                <Copy size={14} />
              </button>
              {canGroup && (
                <button
                  type="button"
                  className="ex-opt-btn"
                  onClick={onGroup}
                  title="Group selection (Ctrl+G)"
                  aria-label="Group selection"
                >
                  <Group size={14} />
                </button>
              )}
              {canUngroup && (
                <button
                  type="button"
                  className="ex-opt-btn"
                  onClick={onUngroup}
                  title="Ungroup (Ctrl+Shift+G)"
                  aria-label="Ungroup selection"
                >
                  <Ungroup size={14} />
                </button>
              )}
              <button
                id="board-prop-delete-btn"
                type="button"
                className="ex-opt-btn danger"
                onClick={onDelete}
                title="Delete (Backspace / Delete)"
                aria-label="Delete selection"
              >
                <Trash2 size={14} />
              </button>
            </div>
          </div>
        </>
      )}
    </aside>
  );
}
