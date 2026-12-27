import { useMemo, useState } from 'react';
import {
  ArrowLeftRight,
  Film,
  Image as ImageIcon,
  Layers,
  Search,
  Star,
  Trash2,
  X,
} from 'lucide-react';
import {
  SPLIT_SCREEN_TEMPLATES,
  SPLIT_SCREEN_TEMPLATE_BY_ID,
  polygonToSvgPoints,
  type SplitScreenCategoryId,
  type SplitScreenTemplate,
} from './splitScreenTemplates';
import { STOCK_4K_CLIPS, type Stock4kClip } from './stock4kCatalog';
import type { MediaAsset, SplitScreenLayoutState } from './types';

const FAV_STORAGE_KEY = 'gleedwave_cut_split_favs_v1';

function loadSavedFavs(): string[] {
  try {
    const raw = localStorage.getItem(FAV_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}

interface SplitScreenTemplatesPanelProps {
  activeLayout: SplitScreenLayoutState | null;
  mediaBin: MediaAsset[];
  onSelectTemplate: (template: SplitScreenTemplate) => void;
  onUpdateLayout: (patch: Partial<SplitScreenLayoutState>) => void;
  onClearLayout: () => void;
  onAssignSlotAsset: (slotIndex: number, asset: MediaAsset) => void;
  onAssignSlotStock: (slotIndex: number, stock: Stock4kClip) => void;
  onClearSlot: (slotIndex: number) => void;
  onSwapSlots: (slotA: number, slotB: number) => void;
  onOpenPhotosForSlot?: (slotIndex: number) => void;
}

export function SplitScreenTemplatesPanel({
  activeLayout,
  mediaBin,
  onSelectTemplate,
  onUpdateLayout,
  onClearLayout,
  onAssignSlotAsset,
  onAssignSlotStock,
  onClearSlot,
  onSwapSlots,
  onOpenPhotosForSlot,
}: SplitScreenTemplatesPanelProps) {
  const [category, setCategory] = useState<SplitScreenCategoryId>('all');
  const [search, setSearch] = useState('');
  const [favorites, setFavorites] = useState<string[]>(() => loadSavedFavs());
  const [pickingSlot, setPickingSlot] = useState<number | null>(null);
  const [swapSource, setSwapSource] = useState<number | null>(null);

  const toggleFav = (id: string) => {
    setFavorites((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try {
        localStorage.setItem(FAV_STORAGE_KEY, JSON.stringify(next));
      } catch {
        // ignore storage quota
      }
      return next;
    });
  };

  const counts = useMemo(() => {
    return {
      all: SPLIT_SCREEN_TEMPLATES.length,
      favorites: favorites.length,
      '2-screen': SPLIT_SCREEN_TEMPLATES.filter((t) => t.panelGroup === '2-screen').length,
      '3-screen': SPLIT_SCREEN_TEMPLATES.filter((t) => t.panelGroup === '3-screen').length,
      '4-screen': SPLIT_SCREEN_TEMPLATES.filter((t) => t.panelGroup === '4-screen').length,
      '5-6-screen': SPLIT_SCREEN_TEMPLATES.filter((t) => t.panelGroup === '5-6-screen').length,
      dynamic: SPLIT_SCREEN_TEMPLATES.filter((t) => t.isDynamic).length,
    };
  }, [favorites]);

  const filteredTemplates = useMemo(() => {
    const q = search.trim().toLowerCase();
    return SPLIT_SCREEN_TEMPLATES.filter((t) => {
      if (category === 'favorites' && !favorites.includes(t.id)) return false;
      if (category === 'dynamic' && !t.isDynamic) return false;
      if (
        (category === '2-screen' ||
          category === '3-screen' ||
          category === '4-screen' ||
          category === '5-6-screen') &&
        t.panelGroup !== category
      ) {
        return false;
      }
      if (q) {
        return (
          t.name.toLowerCase().includes(q) ||
          t.subtitle.toLowerCase().includes(q) ||
          `${t.slots.length}-screen`.includes(q)
        );
      }
      return true;
    });
  }, [category, favorites, search]);

  const activeTemplate = activeLayout
    ? SPLIT_SCREEN_TEMPLATE_BY_ID[activeLayout.templateId] ?? null
    : null;

  const visualMedia = useMemo(
    () => (mediaBin ?? []).filter((m) => m.kind === 'video' || m.kind === 'image'),
    [mediaBin],
  );

  const categories: { id: SplitScreenCategoryId; label: string; count: number }[] = [
    { id: 'all', label: 'All', count: counts.all },
    { id: 'favorites', label: 'Favorites', count: counts.favorites },
    { id: '2-screen', label: '2-Screen', count: counts['2-screen'] },
    { id: '3-screen', label: '3-Screen', count: counts['3-screen'] },
    { id: '4-screen', label: '4-Screen', count: counts['4-screen'] },
    { id: '5-6-screen', label: '5–6 Screen', count: counts['5-6-screen'] },
    { id: 'dynamic', label: 'Dynamic', count: counts.dynamic },
  ];

  return (
    <div className="cut-v2-lib-body cut-split-panel" id="cut-split-templates-panel">
      <div className="cut-split-header">
        <div className="cut-split-title-row">
          <Layers size={14} color="#7c5cff" />
          <strong>Split-Screen Layouts</strong>
          <span className="cut-split-badge mono">{SPLIT_SCREEN_TEMPLATES.length}</span>
        </div>
      </div>

      {/* Search */}
      <div className="cut-v2-search-box">
        <Search size={13} />
        <input
          id="cut-template-search-input"
          type="text"
          placeholder="Search split-screen layouts…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          aria-label="Search split-screen templates"
        />
      </div>

      {/* Category Chips with counts */}
      <div className="cut-split-cats" role="tablist" aria-label="Split-Screen Categories">
        {categories.map((cat) => (
          <button
            key={cat.id}
            id={`cut-split-cat-${cat.id}`}
            type="button"
            role="tab"
            aria-selected={category === cat.id}
            className={`cut-split-cat-pill ${category === cat.id ? 'active' : ''}`}
            onClick={() => setCategory(cat.id)}
          >
            <span>{cat.label}</span>
            <span className="cut-split-cat-count mono">{cat.count}</span>
          </button>
        ))}
      </div>

      <div className="cut-v2-lib-scroll">
        {/* Active Split-Screen Container Controls */}
        {activeLayout && activeTemplate && (
          <div className="cut-split-active-box" id="cut-split-active-controls">
            <div className="cut-split-active-head">
              <div>
                <strong>{activeTemplate.name}</strong>
                <span className="cut-split-active-sub">
                  {activeTemplate.slots.length} Slots · Active on Canvas
                </span>
              </div>
              <button
                id="cut-split-clear-layout-btn"
                type="button"
                className="cut-micro-btn danger"
                onClick={onClearLayout}
                title="Remove Split-Screen layout"
              >
                <X size={11} /> Remove
              </button>
            </div>

            {/* Border width & color */}
            <div className="cut-split-border-controls">
              <label className="cut-v2-slider-row">
                <span>Border</span>
                <input
                  id="cut-split-border-width"
                  type="range"
                  className="cut-v2-range cut-v2-range-accent"
                  min={0}
                  max={16}
                  step={1}
                  value={activeLayout.borderWidth}
                  onChange={(e) => onUpdateLayout({ borderWidth: Number(e.target.value) })}
                />
                <span className="cut-v2-num-box mono">{activeLayout.borderWidth}px</span>
              </label>
              <label className="cut-split-color-row">
                <span>Border Color</span>
                <input
                  id="cut-split-border-color"
                  type="color"
                  value={activeLayout.borderColor || '#0f172a'}
                  onChange={(e) => onUpdateLayout({ borderColor: e.target.value })}
                  aria-label="Split-screen border color"
                />
              </label>
            </div>

            {/* Per-Slot Assign / Swap / Clear */}
            <div className="cut-split-slot-list">
              {activeTemplate.slots.map((slotDef) => {
                const slotData = activeLayout.slots.find((s) => s.slotIndex === slotDef.index);
                const isPicking = pickingSlot === slotDef.index;
                const isSwapSrc = swapSource === slotDef.index;
                return (
                  <div
                    key={slotDef.index}
                    id={`cut-split-slot-ctrl-${slotDef.index}`}
                    className={`cut-split-slot-row ${slotData?.mediaId ? 'filled' : ''} ${isSwapSrc ? 'swap-src' : ''}`}
                  >
                    <span className="cut-split-slot-num mono">{slotDef.index}</span>
                    <button
                      type="button"
                      className="cut-split-slot-pick"
                      onClick={() => setPickingSlot(isPicking ? null : slotDef.index)}
                      title="Click to choose video or photo for this slot"
                    >
                      {slotData?.name || `Drop Video / Photo ${slotDef.index}`}
                    </button>
                    <button
                      type="button"
                      className={`cut-micro-btn ${isSwapSrc ? 'active' : ''}`}
                      title={
                        swapSource === null
                          ? 'Swap with another slot'
                          : isSwapSrc
                            ? 'Cancel swap'
                            : `Swap Slot ${swapSource} ↔ Slot ${slotDef.index}`
                      }
                      onClick={() => {
                        if (swapSource === null) {
                          setSwapSource(slotDef.index);
                        } else if (swapSource === slotDef.index) {
                          setSwapSource(null);
                        } else {
                          onSwapSlots(swapSource, slotDef.index);
                          setSwapSource(null);
                        }
                      }}
                    >
                      <ArrowLeftRight size={10} />
                    </button>
                    {slotData?.mediaId && (
                      <button
                        type="button"
                        className="cut-micro-btn"
                        title="Clear slot"
                        onClick={() => onClearSlot(slotDef.index)}
                      >
                        <Trash2 size={10} />
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {/* Inline Quick Picker when a slot is selected */}
            {pickingSlot !== null && (
              <div className="cut-split-quick-picker" id="cut-split-slot-picker">
                <div className="cut-split-picker-head">
                  <span>Fill Slot {pickingSlot}</span>
                  <div style={{ display: 'flex', gap: 4 }}>
                    {onOpenPhotosForSlot && (
                      <button
                        type="button"
                        className="cut-micro-btn"
                        onClick={() => {
                          const target = pickingSlot;
                          setPickingSlot(null);
                          onOpenPhotosForSlot(target);
                        }}
                      >
                        <ImageIcon size={10} /> Photos
                      </button>
                    )}
                    <button
                      type="button"
                      className="cut-micro-btn"
                      onClick={() => setPickingSlot(null)}
                    >
                      <X size={10} />
                    </button>
                  </div>
                </div>
                <div className="cut-split-picker-grid">
                  {visualMedia.map((asset) => (
                    <button
                      key={asset.id}
                      type="button"
                      className="cut-split-picker-tile"
                      onClick={() => {
                        onAssignSlotAsset(pickingSlot, asset);
                        setPickingSlot(null);
                      }}
                      title={`Assign ${asset.name} to Slot ${pickingSlot}`}
                    >
                      {asset.thumbnails?.[0] ? (
                        <img src={asset.thumbnails[0]} alt={asset.name} />
                      ) : (
                        <Film size={14} />
                      )}
                      <span>{asset.name}</span>
                    </button>
                  ))}
                  {STOCK_4K_CLIPS.slice(0, 6).map((clip) => (
                    <button
                      key={clip.id}
                      type="button"
                      className="cut-split-picker-tile"
                      onClick={() => {
                        onAssignSlotStock(pickingSlot, clip);
                        setPickingSlot(null);
                      }}
                      title={`Assign ${clip.title} to Slot ${pickingSlot}`}
                    >
                      <img src={clip.posterUrl} alt={clip.title} crossOrigin="anonymous" />
                      <span>{clip.title}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        )}

        {/* Wireframe Preview Card Grid */}
        <div className="cut-split-grid" role="list" aria-label="Split-Screen Templates">
          {filteredTemplates.map((tpl) => {
            const isActive = activeLayout?.templateId === tpl.id;
            const isFav = favorites.includes(tpl.id);
            return (
              <div
                key={tpl.id}
                id={`cut-template-${tpl.id}`}
                role="listitem"
                className={`cut-split-card ${isActive ? 'active' : ''}`}
                onClick={() => onSelectTemplate(tpl)}
                title={`${tpl.name} — ${tpl.subtitle} (${tpl.slots.length} clips)`}
              >
                <div className="cut-split-wireframe-wrap">
                  <svg
                    viewBox="0 0 160 90"
                    className="cut-split-wireframe-svg"
                    aria-hidden="true"
                  >
                    <rect
                      x="1"
                      y="1"
                      width="158"
                      height="88"
                      rx="3"
                      className="cut-wf-bg"
                    />
                    {tpl.slots.map((slot) => (
                      <g key={slot.index}>
                        <polygon
                          points={polygonToSvgPoints(slot.polygon, 160, 90)}
                          className="cut-wf-slot"
                        />
                        <text
                          x={(slot.labelPos[0] / 100) * 160}
                          y={(slot.labelPos[1] / 100) * 90}
                          textAnchor="middle"
                          dominantBaseline="central"
                          className="cut-wf-num"
                        >
                          {slot.index}
                        </text>
                      </g>
                    ))}
                  </svg>
                  <button
                    type="button"
                    className={`cut-split-fav-btn ${isFav ? 'active' : ''}`}
                    aria-label={isFav ? `Unfavorite ${tpl.name}` : `Favorite ${tpl.name}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleFav(tpl.id);
                    }}
                  >
                    <Star size={11} fill={isFav ? 'currentColor' : 'none'} />
                  </button>
                  {tpl.isDynamic && <span className="cut-split-dyn-dot">FX</span>}
                </div>
                <div className="cut-split-card-meta">
                  <span className="cut-split-card-name">{tpl.name}</span>
                  <span className="cut-split-card-sub">{tpl.subtitle}</span>
                </div>
              </div>
            );
          })}
        </div>

        {filteredTemplates.length === 0 && (
          <div className="nle-empty-bin">
            <Layers size={20} />
            <span>
              {category === 'favorites'
                ? 'Star any split-screen layout to save it to Favorites.'
                : 'No matching split-screen layouts.'}
            </span>
          </div>
        )}
      </div>
    </div>
  );
}
