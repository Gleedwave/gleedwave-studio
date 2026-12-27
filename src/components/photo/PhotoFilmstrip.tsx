import { useMemo, useRef, type WheelEvent } from 'react';
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ClipboardCopy,
  ClipboardPaste,
  Flag,
  Grid2x2,
  Images,
  LayoutGrid,
  Plus,
  RefreshCw,
  SlidersHorizontal,
  SplitSquareHorizontal,
  Square,
  Star,
  X,
} from 'lucide-react';
import { PHOTO_STARTER_LIBRARY, type PhotoLibraryItem } from '../../photo/photoLibrary';
import type {
  CopiedPhotoEdits,
  FilmstripFilter,
  FilmstripPhotoItem,
  LibraryViewMode,
  PhotoFlag,
  PhotoMeta,
} from './types';

interface PhotoFilmstripProps {
  collapsed: boolean;
  onToggleCollapsed: () => void;
  filter: FilmstripFilter;
  onChangeFilter: (filter: FilmstripFilter) => void;
  libraryViewMode: LibraryViewMode;
  onChangeLibraryViewMode: (mode: LibraryViewMode) => void;
  projectPhotos: FilmstripPhotoItem[];
  activePhotoId: string | null;
  favoriteIds: Set<string>;
  photoMetaMap: Record<string, PhotoMeta>;
  copiedEdits: CopiedPhotoEdits | null;
  showBefore: boolean;
  onToggleBeforeAfter: () => void;
  onSetZoomPreset: (preset: 'fit' | 'fill' | number) => void;
  onSetPhotoRating: (id: string, rating: number) => void;
  onSetPhotoFlag: (id: string, flag: PhotoFlag) => void;
  onSelectProjectPhoto: (id: string) => void;
  onSelectStockPhoto: (item: PhotoLibraryItem) => void;
  onImportPhotosClick: () => void;
  onToggleFavorite: (id: string) => void;
  onCopyEdits: (photoId?: string) => void;
  onPasteEdits: (photoId?: string) => void;
  onSyncAllEdits: () => void;
  onRemovePhoto: (id: string) => void;
}

interface StripCardEntry {
  id: string;
  title: string;
  thumbUrl: string;
  source: 'project' | 'imported' | 'stock';
  edited: boolean;
  removable: boolean;
  projectItem?: FilmstripPhotoItem;
  stockItem?: PhotoLibraryItem;
}

export function PhotoFilmstrip({
  collapsed,
  onToggleCollapsed,
  filter,
  onChangeFilter,
  libraryViewMode,
  onChangeLibraryViewMode,
  projectPhotos,
  activePhotoId,
  favoriteIds,
  photoMetaMap,
  copiedEdits,
  showBefore,
  onToggleBeforeAfter,
  onSetZoomPreset,
  onSetPhotoRating,
  onSetPhotoFlag,
  onSelectProjectPhoto,
  onSelectStockPhoto,
  onImportPhotosClick,
  onToggleFavorite,
  onCopyEdits,
  onPasteEdits,
  onSyncAllEdits,
  onRemovePhoto,
}: PhotoFilmstripProps) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);

  const projectById = useMemo(() => {
    const map = new Map<string, FilmstripPhotoItem>();
    for (const p of projectPhotos) map.set(p.id, p);
    return map;
  }, [projectPhotos]);

  const entries = useMemo<StripCardEntry[]>(() => {
    const projectEntries: StripCardEntry[] = projectPhotos
      .filter((p) => !photoMetaMap[p.id]?.deleted)
      .map((p) => ({
        id: p.id,
        title: p.title,
        thumbUrl: p.thumbUrl,
        source: p.source,
        edited: Boolean(p.edited),
        removable: projectPhotos.length > 1 || p.source !== 'project',
        projectItem: p,
      }));

    const stockEntries: StripCardEntry[] = PHOTO_STARTER_LIBRARY.filter(
      (s) => !photoMetaMap[s.id]?.deleted,
    ).map((s) => {
      const existing = projectById.get(s.id);
      return {
        id: s.id,
        title: s.title,
        thumbUrl: s.thumbUrl,
        source: 'stock',
        edited: Boolean(existing?.edited),
        removable: false,
        projectItem: existing,
        stockItem: s,
      };
    });

    if (filter === 'project') return projectEntries;
    if (filter === 'imported') return projectEntries.filter((e) => e.source === 'imported');
    if (filter === 'stock') return stockEntries;
    if (filter === 'picks') {
      const combined = [
        ...projectEntries,
        ...stockEntries.filter((s) => !projectById.has(s.id)),
      ];
      return combined.filter((e) => photoMetaMap[e.id]?.flag === 'pick');
    }
    if (filter === 'favorites') {
      const combined = [
        ...projectEntries,
        ...stockEntries.filter((s) => !projectById.has(s.id)),
      ];
      return combined.filter((e) => favoriteIds.has(e.id));
    }

    return [
      ...projectEntries,
      ...stockEntries.filter((s) => !projectById.has(s.id)),
    ];
  }, [filter, projectPhotos, projectById, favoriteIds, photoMetaMap]);

  const scrollByAmount = (delta: number) => {
    scrollerRef.current?.scrollBy({ left: delta, behavior: 'smooth' });
  };

  const handleWheel = (e: WheelEvent<HTMLDivElement>) => {
    const el = scrollerRef.current;
    if (!el) return;
    if (Math.abs(e.deltaY) > Math.abs(e.deltaX)) {
      el.scrollLeft += e.deltaY;
    }
  };

  const activeMeta: PhotoMeta = (activePhotoId ? photoMetaMap[activePhotoId] : undefined) ?? {
    rating: 0,
    flag: 'none',
  };
  const picksCount = Object.values(photoMetaMap).filter((m) => !m.deleted && m.flag === 'pick').length;

  return (
    <section
      id="photo-filmstrip"
      className={`photo-filmstrip ${collapsed ? 'is-collapsed' : ''}`}
      aria-label="Photos Filmstrip"
      data-testid="photo-filmstrip"
    >
      {/* Collapsible Thumbnail Strip Body (above the Lightroom bottom action bar like Screenshot 1 & 2) */}
      {!collapsed && libraryViewMode === 'filmstrip' && (
        <div className="photo-filmstrip-body">
          <button
            type="button"
            className="photo-filmstrip-scroll-arrow left"
            onClick={() => scrollByAmount(-360)}
            aria-label="Scroll filmstrip left"
          >
            <ChevronLeft size={15} />
          </button>

          <div
            ref={scrollerRef}
            className="photo-filmstrip-track"
            onWheel={handleWheel}
            role="listbox"
            aria-label="Photos"
          >
            {entries.length === 0 ? (
              <div className="photo-filmstrip-empty">
                {filter === 'picks'
                  ? 'No picked photos yet — press P or click the Flag icon below.'
                  : filter === 'favorites'
                    ? 'No favorite photos yet — click ★ on any photo to bookmark it.'
                    : filter === 'imported'
                      ? 'No imported photos yet — click "+ Import" to add files.'
                      : 'No photos in this view.'}
              </div>
            ) : (
              entries.map((entry) => {
                const isActive = activePhotoId === entry.id;
                const isFav = favoriteIds.has(entry.id);
                const meta = photoMetaMap[entry.id];
                return (
                  <div
                    key={entry.id}
                    role="option"
                    aria-selected={isActive}
                    tabIndex={0}
                    data-filmstrip-id={entry.id}
                    className={`photo-filmstrip-item ${isActive ? 'active' : ''}`}
                    onClick={() => {
                      if (entry.projectItem) {
                        onSelectProjectPhoto(entry.id);
                      } else if (entry.stockItem) {
                        onSelectStockPhoto(entry.stockItem);
                      }
                    }}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        if (entry.projectItem) {
                          onSelectProjectPhoto(entry.id);
                        } else if (entry.stockItem) {
                          onSelectStockPhoto(entry.stockItem);
                        }
                      }
                    }}
                    title={entry.title}
                  >
                    <img
                      src={entry.thumbUrl}
                      alt={entry.title}
                      loading="lazy"
                      decoding="async"
                      crossOrigin="anonymous"
                      className="photo-filmstrip-thumb"
                    />

                    {/* Edited indicator badge */}
                    {entry.edited && (
                      <span
                        className="photo-filmstrip-edited-badge"
                        title="Edited (non-destructive adjustments)"
                      >
                        <SlidersHorizontal size={9} />
                      </span>
                    )}

                    {/* Pick / Reject Flag badge */}
                    {meta?.flag === 'pick' && (
                      <span className="lr-card-flag pick" title="Picked (P)">
                        <Flag size={9} fill="currentColor" />
                      </span>
                    )}
                    {meta?.flag === 'reject' && (
                      <span className="lr-card-flag reject" title="Rejected (X)">
                        <X size={9} />
                      </span>
                    )}

                    {/* Quick hover actions */}
                    <div className="photo-filmstrip-item-actions">
                      <button
                        type="button"
                        className={`photo-filmstrip-mini-btn ${isFav ? 'is-fav' : ''}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          onToggleFavorite(entry.id);
                        }}
                        title={isFav ? 'Unfavorite' : 'Favorite'}
                        aria-label={isFav ? `Unfavorite ${entry.title}` : `Favorite ${entry.title}`}
                      >
                        <Star size={10} fill={isFav ? 'currentColor' : 'none'} />
                      </button>
                      <button
                        type="button"
                        className="photo-filmstrip-mini-btn"
                        onClick={(e) => {
                          e.stopPropagation();
                          onCopyEdits(entry.id);
                        }}
                        title="Copy edits from this photo"
                        aria-label={`Copy edits from ${entry.title}`}
                      >
                        <ClipboardCopy size={10} />
                      </button>
                      <button
                        type="button"
                        className="photo-filmstrip-mini-btn"
                        disabled={!copiedEdits}
                        onClick={(e) => {
                          e.stopPropagation();
                          onPasteEdits(entry.id);
                        }}
                        title="Paste copied edits to this photo"
                        aria-label={`Paste edits to ${entry.title}`}
                      >
                        <ClipboardPaste size={10} />
                      </button>
                      {entry.removable && (
                        <button
                          type="button"
                          className="photo-filmstrip-mini-btn danger"
                          onClick={(e) => {
                            e.stopPropagation();
                            onRemovePhoto(entry.id);
                          }}
                          title="Remove from filmstrip"
                          aria-label={`Remove ${entry.title}`}
                        >
                          <X size={10} />
                        </button>
                      )}
                    </div>

                    <div className="photo-filmstrip-item-label">
                      {(meta?.rating ?? 0) > 0 && (
                        <span className="lr-strip-stars">{'★'.repeat(meta?.rating ?? 0)} </span>
                      )}
                      {entry.title}
                    </div>
                  </div>
                );
              })
            )}
          </div>

          <button
            type="button"
            className="photo-filmstrip-scroll-arrow right"
            onClick={() => scrollByAmount(360)}
            aria-label="Scroll filmstrip right"
          >
            <ChevronRight size={15} />
          </button>
        </div>
      )}

      {/* Bottom Lightroom Action Bar (View Modes | 1-5★ Rating & Pick/Reject | Copy Edit Settings | Fit & Compare) */}
      <div className="photo-filmstrip-header lr-bottom-bar">
        {/* Left: View Mode Toggles + Filmstrip Collapse + Filter Chips */}
        <div className="photo-filmstrip-left">
          <div className="lr-view-switcher" role="group" aria-label="View mode">
            <button
              id="photo-bar-view-grid"
              type="button"
              className={`lr-view-btn ${libraryViewMode === 'grid' ? 'active' : ''}`}
              onClick={() => onChangeLibraryViewMode('grid')}
              title="Grid View"
              aria-label="Grid View"
            >
              <Grid2x2 size={13} />
            </button>
            <button
              id="photo-bar-view-masonry"
              type="button"
              className={`lr-view-btn ${libraryViewMode === 'masonry' ? 'active' : ''}`}
              onClick={() => onChangeLibraryViewMode('masonry')}
              title="Justified Masonry View"
              aria-label="Justified Masonry View"
            >
              <LayoutGrid size={13} />
            </button>
            <button
              id="photo-bar-view-filmstrip"
              type="button"
              className={`lr-view-btn ${libraryViewMode === 'filmstrip' ? 'active' : ''}`}
              onClick={() => onChangeLibraryViewMode('filmstrip')}
              title="Single-Photo Filmstrip View"
              aria-label="Single-Photo Filmstrip View"
            >
              <Square size={13} />
            </button>
          </div>

          <button
            id="photo-filmstrip-toggle"
            type="button"
            className="photo-filmstrip-collapse-btn"
            onClick={onToggleCollapsed}
            aria-expanded={!collapsed}
            title={collapsed ? 'Expand Photos Filmstrip' : 'Collapse Photos Filmstrip'}
          >
            {collapsed ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
            <Images size={12} />
            <span className="photo-filmstrip-count">{entries.length}</span>
          </button>

          <div className="photo-filmstrip-filters" role="tablist" aria-label="Filmstrip filter">
            {(
              [
                { id: 'all', label: 'All' },
                { id: 'picks', label: `Picks${picksCount > 0 ? ` (${picksCount})` : ''}` },
                { id: 'stock', label: 'Stock 100' },
              ] as const
            ).map((chip) => (
              <button
                key={chip.id}
                id={`photo-filmstrip-filter-${chip.id}`}
                type="button"
                role="tab"
                aria-selected={filter === chip.id}
                className={`photo-filmstrip-chip ${filter === chip.id ? 'active' : ''}`}
                onClick={() => {
                  onChangeFilter(chip.id);
                  if (collapsed) onToggleCollapsed();
                }}
              >
                {chip.label}
              </button>
            ))}
          </div>
        </div>

        {/* Center: 1-5★ Rating, Pick/Reject Flags, Copy Edit Settings + Paste/Sync */}
        <div className="lr-bottom-center">
          <div className="lr-rating-pill" role="group" aria-label="Star rating and flags">
            {[1, 2, 3, 4, 5].map((star) => {
              const filled = activeMeta.rating >= star;
              return (
                <button
                  key={star}
                  id={`photo-star-rate-${star}`}
                  type="button"
                  className={`lr-star-btn ${filled ? 'filled' : ''}`}
                  disabled={!activePhotoId}
                  onClick={() => {
                    if (!activePhotoId) return;
                    onSetPhotoRating(activePhotoId, activeMeta.rating === star ? 0 : star);
                  }}
                  title={`Rate ${star} star${star > 1 ? 's' : ''}`}
                  aria-label={`Rate ${star} star${star > 1 ? 's' : ''}`}
                >
                  <Star size={12} fill={filled ? 'currentColor' : 'none'} />
                </button>
              );
            })}

            <span className="lr-pill-sep" />

            <button
              id="photo-flag-pick-btn"
              type="button"
              className={`lr-flag-btn pick ${activeMeta.flag === 'pick' ? 'active' : ''}`}
              disabled={!activePhotoId}
              aria-pressed={activeMeta.flag === 'pick'}
              onClick={() => {
                if (!activePhotoId) return;
                onSetPhotoFlag(activePhotoId, activeMeta.flag === 'pick' ? 'none' : 'pick');
              }}
              title="Flag as Pick (P)"
              aria-label="Flag as Pick"
            >
              <Flag size={12} fill={activeMeta.flag === 'pick' ? 'currentColor' : 'none'} />
            </button>
            <button
              id="photo-flag-reject-btn"
              type="button"
              className={`lr-flag-btn reject ${activeMeta.flag === 'reject' ? 'active' : ''}`}
              disabled={!activePhotoId}
              aria-pressed={activeMeta.flag === 'reject'}
              onClick={() => {
                if (!activePhotoId) return;
                onSetPhotoFlag(activePhotoId, activeMeta.flag === 'reject' ? 'none' : 'reject');
              }}
              title="Flag as Reject (X)"
              aria-label="Flag as Reject"
            >
              <X size={12} />
            </button>
          </div>

          <button
            id="photo-filmstrip-copy-edits-btn"
            type="button"
            className="photo-filmstrip-btn lr-copy-edits-pill"
            onClick={() => onCopyEdits()}
            title="Copy Edit Settings (adjustments, color grading, LUT & masks)"
          >
            <ClipboardCopy size={12} />
            <span>Copy Edit Settings</span>
          </button>

          {copiedEdits && (
            <button
              id="photo-filmstrip-paste-edits-btn"
              type="button"
              className="photo-filmstrip-btn primary"
              onClick={() => onPasteEdits()}
              title={`Paste edits copied from "${copiedEdits.sourceTitle}"`}
            >
              <ClipboardPaste size={12} />
              <span>Paste</span>
            </button>
          )}

          {projectPhotos.length >= 2 && (
            <button
              id="photo-filmstrip-sync-all-btn"
              type="button"
              className="photo-filmstrip-btn"
              onClick={onSyncAllEdits}
              title="Sync active photo's edits across all project photos"
            >
              <RefreshCw size={12} />
              <span>Sync</span>
            </button>
          )}
        </div>

        {/* Right: Import + Fit Zoom Dropdown + Before/After Compare */}
        <div className="photo-filmstrip-right">
          <button
            id="photo-filmstrip-import-btn"
            type="button"
            className="photo-filmstrip-btn"
            onClick={onImportPhotosClick}
            title="Import photos into filmstrip"
          >
            <Plus size={12} />
            <span>Import</span>
          </button>

          <select
            id="photo-zoom-fit-select"
            className="lr-fit-select"
            aria-label="Zoom preset"
            defaultValue="fit"
            onChange={(e) => {
              const v = e.target.value;
              if (v === 'fit' || v === 'fill') onSetZoomPreset(v);
              else onSetZoomPreset(Number(v));
            }}
          >
            <option value="fit">Fit</option>
            <option value="fill">Fill</option>
            <option value="0.5">50%</option>
            <option value="1">100%</option>
            <option value="2">200%</option>
          </select>

          <button
            id="photo-before-after-btn"
            type="button"
            className={`photo-filmstrip-btn ${showBefore ? 'primary' : ''}`}
            aria-pressed={showBefore}
            onClick={onToggleBeforeAfter}
            title="Toggle Before / After comparison"
            aria-label="Toggle Before / After comparison"
          >
            <SplitSquareHorizontal size={12} />
            <span>{showBefore ? 'Before' : 'Compare'}</span>
          </button>
        </div>
      </div>
    </section>
  );
}
